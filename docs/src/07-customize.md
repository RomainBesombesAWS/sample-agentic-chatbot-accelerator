# Customize Logos

Logos consists of four core components:

1. Generative AI component
   - Handles plain RAG and agentic RAG operations
   - Powered by Amazon Bedrock

2. Web Application
   - Provides the user interface

3. GraphQL API
   - Connects frontend and backend services
   - Manages data flow between components

4. Infrastructure as Code
   - Manages deployment architecture
   - Automates resource provisioning

The following sections present three scenarios to help developers customize Logos for their specific project requirements.


## Fast Track Scenario

For customers looking to build a chatbot using knowledge bases and APIs, Logos provides an ideal foundation. This scenario requires minimal customization, focusing only on essential configurations.

The required changes are limited to:

- Configure Knowledge Base inference settings
- Define agent instructions
- Implement custom action groups

No modifications are needed for the UI components or API layer. Developers only need to add custom action groups to `~/lib/action-groups/` and adjust the inference configuration for agent settings.

This approach allows developers to focus on leveraging Amazon Bedrock's capabilities effectively. By handling the infrastructure and basic components, Logos enables developers to concentrate on optimizing Knowledge Bases and Agents to solve customer-specific requirements.

## Accelerator Scenario

This scenario addresses cases where you want to build an agent-based chatbot with some customization on the generative AI tools or techniques to adopt. For example, using an open-source framework like LangGraph instead of Amazon Bedrock, while still maintaining knowledge base interactions. Only the generative AI component requires modification, while other components remain unchanged.

Required modifications:

1. Update the message processing Lambda function (`~/lib/genai-interface/functions/agent/index.py`):
   - Maintain compatibility by respecting the output payload format
   - Ensure proper usage of the `send_to_client` function calls
   - Integration remains straightforward if payload structure is preserved

2. Enhance the `genai_core` library (`~/lib/shared/layers/python-sdk/genai_core/`):
   - Add your generative AI-specific implementations
   - Follow the pattern established in the caller module (e.g., `~/lib/shared/layers/python-sdk/genai_core/bedrock/callers.py`)
   - Maintain the Lambda function's role as a client to the `genai_core` library
   - Keep the Lambda handler simple by delegating complexity to the library

This approach allows for framework flexibility while preserving the existing architecture's benefits and maintaining clean separation of concerns.


## Feature Extension Scenario

This scenario covers adding new features to the web application that require changes across multiple components. Such additions typically impact:

- Architecture components
- Web application interface
- GraphQL API layer

Note that the generative AI component may remain unchanged, depending on the feature's nature.

For example, the document management feature implementation demonstrates this pattern. This feature added document upload, listing, and deletion capabilities to the web application without requiring changes to the underlying generative AI components.

Reference the document management feature implementation ([merge request](https://gitlab.aws.dev/genaiic-reusable-assets/shareable-assets/logos/-/merge_requests/30)) to understand the typical scope of changes required, including modifications to architecture, web components, and API endpoints.

## Template Scenario

When your primary interest is in Logos' technical stack but your use case differs significantly from RAG-based applications, starting with Logos might not be optimal.

Consider this example use case:
- Media content upload (movies, TV shows)
- Content-aware chatbot for scene navigation (e.g., "show me a fighting scene")

This type of application diverges substantially from Logos' RAG-based architecture. Implementing it would require:

- Removing Bedrock Knowledge Base components
- Eliminating inference configurations
- Restructuring core functionality

For such cases, we recommend starting with the [serverless starter pack](https://gitlab.aws.dev/genaiic-reusable-assets/demo-artifacts/serverless-starter-pack) instead. This foundation project:

- Uses the same technical stack as Logos
- Provides basic LLM interaction via Amazon Bedrock
- Offers a simpler starting point for custom implementations
