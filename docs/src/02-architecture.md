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

Note (todo): use a more detailed diagram.

## API

AWS AppSync's GraphQL implementation requires a well-defined [schema](../../lib/api/schema/schema.graphql) that specifies all API operations (queries, mutations, and subscriptions) along with their associated types. This schema-first approach ensures clear contract between the client and server. Below is a detailed breakdown of the API components.

### Queries

The following read operations are available through the GraphQL API:

- `listSessions`: Retrieves all conversation threads associated with a specific user from the DynamoDB sessions table. Each session represents a distinct conversation context.
- `getSession`: Fetches detailed information for a single conversation session by its unique identifier.
- `getPresignedUrl`: Generates temporary authenticated access URLs for S3 objects. Parameters include: S3 URI of the object (required), and the page number for paginated content (optional). The presigned URLs expire after 10 minutes and are regenerated on-demand when users access source links.
- `listConfigurations`: Returns both user-specific custom configurations and globally shared configurations available across all users.

**Authentication Note**: All API operations require valid Amazon Cognito authentication tokens. Unauthenticated requests will be rejected.


### Mutations

The following write operations are available through the GraphQL API:

- `sendQuery`: Initiates answer generation by dispatching user queries to the SNS message broker.
- `deleteUserSessions`: Performs a bulk deletion of all sessions associated with a specific user from the DynamoDB sessions table.
- `deleteSession`: Removes a single specified session from the system.
- `publishResponse`: Handles the publication of model-generated content in two modes: 1) **Streaming Tokens**: Directly published to the API for real-time streaming; 2) **Complete Responses**: Routed through the message broker and outbound queue for guaranteed delivery. This mutation uses `aws_iam` authorization and is exclusively called by backend Lambda functions. The dual-path approach ensures optimal streaming performance while maintaining fault tolerance for final responses.
- `createConfiguration`: Establishes user-specific custom configurations for Bedrock Knowledge Base. These configurations are private and accessible only to the creating user.
- `deleteConfiguration`: Removes custom configurations. Protected shared configurations cannot be deleted through this mutation.
- `publishFeedback`: Publish feedback to the respective *session*-*message*. The message has to exist in the DynamoDB sessions table. 

### Subscriptions

The API supports real-time message delivery through the `receiveMessages` subscription, which:

- Establishes WebSocket connections for instant message delivery
- Utilizes the `@aws_subscribe` directive to listen for `publishResponse` mutation events
- Implements `@aws_cognito_user_pools` directive for secure, authenticated connections
- Enables immediate client-side updates for streaming tokens and complete responses

This subscription architecture is optimized for real-time chat applications, ensuring secure and efficient message delivery while maintaining session persistence.

## Document processing pipeline

<figure id="fig-pipeline" style="text-align: center;">
  <img src="../imgs/02-architecture/document-processing-pipeline.png" alt="method-Pipeline" style="max-width: 95%;">
  <figcaption>Figure 2: Document processing pipeline.</figcaption>
</figure>

[Figure 2](#fig-pipeline) demonstrates an AWS Step Functions workflow that prepares diverse document types for integration with Amazon Bedrock Knowledge Bases. The workflow processes:

- All [natively supported Bedrock Knowledge Bases formats](https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base-ds.html#kb-ds-supported-doc-formats-limits)
- Multimedia content (video and audio files)

The workflow architecture, shown in [Figure 2](#fig-doc-processing), comprises four core components:

1. **Kick-off condition**
      - Triggered by file uploads to the `inputs/` prefix in the data S3 bucket
      - Utilizes a centralized "datalake bucket" for storing inputs, intermediate artifacts, and processed outputs
      - Implements parallel processing through map states for multiple resources

2. **Caching Mechanism**
      - Creates and maintains document processing states in DynamoDB
      - Implements three processing paths:
        - Skip processing for previously processed documents
        - Wait for completion of in-progress documents
        - Initialize processing for new documents

3. **Processing Logic**
      - Handles different file types through specialized workflows:
        - **Native formats**: Direct transfer to destination (PDFs, Word documents, CSV, TXT, HTML, markdown)
        - **Multimedia files**: Processing through SQS Transcribe queue and Lambda-powered transcription
        - **Queue-based processing**: Implements status monitoring with Lambda completion markers
        - **Unsupported formats**: Graceful exit with appropriate status indicators

4. **Metadata Management**
      - Generates required JSON metadata files for Bedrock Knowledge Bases compatibility
      - Creates paired metadata files (e.g., `toto.txt.json` for `toto.txt`)
      - Initializes with basic `filename` attribute
      - Supports extensible metadata through custom implementations


Processed documents are stored in the `knowledge-base-data-source` prefix. While the CDK construct automatically configures data source associations, synchronization with Bedrock Knowledge Bases requires manual intervention through either:

- AWS Management Console
- AWS CLI commands

The synchronization process triggers Bedrock Knowledge Bases' managed chunking and embedding operations, with parameters defined in the [CDK configuration](../../bin/config.ts).