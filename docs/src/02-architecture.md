# Solution


## Architecture

<figure id="fig-architecture" style="text-align: center;">
  <img src="../imgs/02-architecture/architecture.png" alt="method-Architecture" style="max-width: 95%;">
  <figcaption>Figure 1: Architecture.</figcaption>
</figure>

[Figure 1](#fig-architecture) illustrates the high-level architecture of Logos. The solution leverages the following key AWS services:

- **Amazon CloudFront**: A fast content delivery network (CDN) that securely distributes static web applications hosted in Amazon S3, ensuring low-latency access worldwide.
- **Amazon Cognito**: Handles user authentication and authorization, providing secure access control to the web application.
- **AWS AppSync**: Powers the GraphQL API layer, managing real-time message handling, user session management, and configuration operations with built-in WebSocket support.
- **Amazon SNS**: Acts as a fully managed pub/sub messaging service, orchestrating notifications for incoming messages and client-side rendering requests.
- **Amazon SQS**: Provides distributed message queuing for both incoming requests and outgoing messages, ensuring message durability and fault tolerance.
- **Amazon DynamoDB**: A fully managed NoSQL database service that stores user sessions, inference configurations, and document processing states.
- **AWS Lambda**: Implements serverless business logic for API queries, including integration with Amazon Bedrock for response generation and configuration management.
- **Amazon OpenSearch Serverless**: Delivers a fully managed vector database solution for efficient storage and retrieval of embeddings without operational overhead.
- **Amazon Bedrock Knowledge Bases**: Manages document embeddings and leverages foundation models to generate contextually relevant responses based on vector database queries.
- **AWS Step Functions**: Orchestrates complex document processing workflows, including the integration with Amazon Transcribe for converting audio/video content into searchable text, enabling comprehensive document ingestion into knowledge bases.

## Document processing pipeline

<figure id="fig-pipeline" style="text-align: center;">
  <img src="../imgs/02-architecture/document-processing-pipeline.svg" alt="method-Pipeline" style="max-width: 95%;">
  <figcaption>Figure 2: Document processing pipeline.</figcaption>
</figure>

[Figure 2](#fig-pipeline) demonstrates an AWS Step Functions workflow that prepares diverse document types for integration with Amazon Bedrock Knowledge Bases. The workflow processes:

- All [natively supported Bedrock Knowledge Bases formats](https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base-ds.html#kb-ds-supported-doc-formats-limits)
- Multimedia content (video and audio files)

The workflow architecture is shown in [Figure 2](#fig-pipeline). The high-level steps are as follows:

1. **Kick-off condition**
    - Triggered by file uploads to the _inputPrefix_ (see `configs.ts`, e.g. `inputs/`) prefix in the Amazon S3 _data-bucket_ (handled by Amazon EventBridge)
    - Processing state is stored the _document-state_ table (Amazon DynamoDB)
    - A unique _documentId_ is associated to the document

2. **Locking - Concurrency Handling**
    - Check request timestamp for expiry, the latest request timestamp is stored in the _document-state_ table.
    - Check document hash (Entity Tag) to remove unnecessary reprocessing
    - Lock the document for processing, tag it as locked in the _document-state_ table

3. **CleanUp**
    - Remove previously intermediary processing data specific to the document, stored under _processingPrefix_ (see `configs.ts`, e.g. `processing`)
    - Remove previous processing result stored  _dataSourcePrefix_ (see `configs.ts`, e.g. `knowledge-base-data-source`)
    - Copy the file from _inputPrefix_ to _processingPrefix_/_documentId_/_stagingMidfix_
      - If the file does not exits, or in case of failure to copy, this translates to removing the document record (i.e. equivalent to _DELETE DOCUMENT_)
      - If the copy is successful, the _new_ processing is launched

3. **Processing Logic**
      - Handles different file types through specialized workflows:
        - **Native formats**: Direct transfer to destination (PDFs, Word documents, Excel sheets, CSV, TXT, HTML, markdown)
        - **Multimedia files**: Processing through Amazon Transcribe
        - **Formatted JSON files**: Processing JSON in the following format: ```{"text": "...", "metadata": {...}}```
        - **Presentations** (PPT/PPTX/ODP/PPS/PPSX extensions): Reformatting to PDFs via `libreoffice` and then pursuing the native formats logic;
        - **Unsupported formats**: Graceful exit with appropriate status indicators
      - At the end of processing, the output is copied to the  _dataSourcePrefix_, metadata is added in subsequent steps.

4. **Metadata Management**
      - Generates required JSON metadata files for Bedrock Knowledge Bases compatibility
      - Creates paired metadata files (e.g., `toto.txt.metadata.json` for `toto.txt`)
      - Initializes with basic `filename` attribute
      - Supports extensible metadata through custom implementations

5. **Unlocking - Concurrency Handling**
      - The document is finally unlocked (`LockedBy` flag is removed from the _document-state_ table).
      - A document is considered unlocked if the document does not exist in the _document-state_ table, or if the flag (/column) `LockedBy` is missing.

Processed documents are stored in the _dataSourcePrefix_ (see `configs.ts`, e.g. `knowledge-base-data-source`). A Knowledge Base ingestion job is triggered automatically.

## Agents with AWS Strands

The Logos platform integrates [AWS Strands](https://github.com/awslabs/strands) as its primary agentic framework, providing sophisticated conversational AI capabilities with tool integration and streaming responses. AWS Strands is an open-source framework that enables the creation of intelligent agents capable of reasoning, tool usage, and maintaining conversation context.

The agent system is built around several key components that work together to provide a seamless conversational experience. The [create_agent](../../lib/shared/layers/python-sdk/genai_core/aws_strands/agents/factory.py) factory function serves as the central orchestrator for agent initialization, performing configuration loading, tool initialization, and model setup in a coordinated workflow.

Configuration loading retrieves agent configurations from DynamoDB using the agent name and version as composite keys. Each configuration includes system instructions that define the agent's instruction, tool definitions specifying available capabilities, tool parameters for configuring specific tool instances, and access control settings distinguishing between private and public agents.

Tool initialization dynamically instantiates tools based on the agent configuration. Knowledge Base Tools create dedicated retrieval capabilities for each connected Amazon Bedrock Knowledge Base, allowing agents to access domain-specific information. Registry Tools initialize standard utilities from the [AVAILABLE_TOOLS](../../lib/shared/layers/python-sdk/genai_core/aws_strands/tools/registry.py) registry, such as date and time functions. The system also supports an "Agents as Tools" pattern, enabling tools that invoke other agents to implement orchestrator design patterns.

Model configuration sets up the Amazon Bedrock model with specified parameters including model selection (supporting Nova, Claude, and other Bedrock models), inference parameters such as temperature, top-p, max tokens, and stop sequences, plus prompt caching for supported models to improve performance.

The platform supports multiple conversation management strategies to handle chat history and context effectively. The sliding window approach maintains a configurable window of recent messages for context while managing memory usage. The summarizing strategy automatically condenses older conversation history to preserve context while reducing token consumption. The null strategy treats each interaction independently without maintaining conversation state.

Agent sessions are persisted using Amazon S3, enabling conversation continuity across multiple interactions, scalable session storage without operational overhead, and automatic session cleanup and management.

### Streaming Response Handling

The [StrandsAgentCaller](../../lib/shared/layers/python-sdk/genai_core/aws_strands/agents/runner.py) manages real-time streaming of agent responses through a sophisticated token processing system that categorizes response tokens into three types: thinking tokens that represent the agent's internal reasoning process, providing transparency into decision-making; final response tokens that contain the actual response content intended for the user; and stream complete signals that mark the end of the response stream.

Responses are delivered to the frontend through AWS AppSync's real-time capabilities using WebSocket connections for low-latency streaming, GraphQL mutations (`publishResponse`) to broadcast tokens to connected clients, and automatic reconnection with error handling to ensure reliable delivery.

### AI Tools

The agent tool system provides extensible capabilities through a registry-based architecture encompassing three essential types of tools.

- [RetrieverTool](../../lib/shared/layers/python-sdk/genai_core/aws_strands/tools/as_objects.py#72) enables agents to query Amazon Bedrock Knowledge Bases, with tool names dynamically defined based on knowledge base metadata to support multiple knowledge base connections per agent.
- [InvokeSubAgentTool](../../lib/shared/layers/python-sdk/genai_core/aws_strands/tools/as_objects.py#133) enables agents to invoke specialized sub-agents as tools, taking a JSON string input containing the payload to pass to the sub-agent, with payload specifications defined by end users through the role form in the Logos application.
- [Tools as functions](../../lib/shared/layers/python-sdk/genai_core/aws_strands/tools/as_functions.py) contain a set of tools that require no configuration beyond LLM input argument parsing. This section is project-specific and designed for extension. Logos includes pre-built examples such as a Date/Time Tool that provides current date and time information with timezone support, and a Weather stub Tool that returns consistent forecasts for testing parameter parsing in multi-agent scenarios.

It's important to note that [tools as objects](../../lib/shared/layers/python-sdk/genai_core/aws_strands/tools/as_objects.py) are parameterized tools requiring runtime configuration beyond the LLM's parsing capabilities. For example, the knowledge base ID serves as such a configuration element in the retriever tool.

The [tool registry](lib/shared/layers/python-sdk/genai_core/aws_strands/tools/registry.py) maintains a catalog of available tools with metadata including tool descriptions for documentation, factory functions that create tools upon invocation, and sub-agent invocation flags for hierarchical agent architectures.

### Integration with Logos Platform

The AWS Strands integration seamlessly connects with other Logos components through authentication via Amazon Cognito for user identity and access control, real-time updates using AWS AppSync for streaming responses and notifications, document processing integration with the document pipeline for knowledge base updates, and configuration management that stores agent configurations in Amazon DynamoDB for scalability and performance.

### Future Enhancements

Planned enhancements for the AWS Strands integration include advanced tool configuration with dynamic tool loading that will allow users to register MCP servers from the application, and multi-agent orchestration approaches including Graph, Workflow, and Swarm patterns.
