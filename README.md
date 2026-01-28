# Agentic Chatbot Accelerator

The Agentic Chatbot Accelerator (internal name, Logos) is a web application deployment solution that utilizes Infrastructure as Code (CDK) to enable customers to create agentic chatbots. Built on AWS Strands and Bedrock AgentCore, this solution streamlines the development of agentic-powered chatbot.

## Architecture

![Architecture](./docs/imgs/architecture.png)

- **Frontend & User Access**
  - *React Static Website* Hosted on Amazon S3 and distributed via Amazon CloudFront
  - *User Authentication*: Managed via Amazon Cognito
  - *GraphQL API*: AWS AppSync serves as the primary interface for backend communication
- **AI Chatbot Service**
  - *User Message Flow*:
    - Users send messages through an AppSync mutation and subscribe to responses via GraphQL subscription
    - Inbound messages are published to an SNS topic
  - *Inbound Message Handler* (Lambda):
    - Subscribes to SNS for incoming messages
    - Invokes an agent hosted on Bedrock AgentCore runtime
    - Saves conversation history to DynamoDB for UI rendering
    - Publishes tokens and final responses to an outgoing SNS topic
  - *Outbound Message Handler* (Lambda):
    - Subscribes to the outgoing SNS topic
    - Publishes responses back through AppSync GraphQL subscription for real-time delivery to clients
- **Agent Factory**
  - **AppSync Resolvers**: Handle CRUD operations for Bedrock AgentCore runtimes
  - **Agent Configuration**:
    - ECR image contains AWS Strands Agents with flexible configuration options
    - Runtime configurations are dynamically applied based on settings stored in DynamoDB
    - Supports Create/Delete runtime, Endpoint management, and Favorite endpoint persistence
  - **Agent Runtime Dependencies**:
    - **Foundation Models**: Serverless models hosted on Amazon Bedrock
    - **Data Sources**: Bedrock Knowledge Bases for semantic search and retrieval-augmented generation (RAG)
    - **Storage**: DynamoDB for state and configuration management

## UX Flow

### Chatbot Experience

![Chatbot Experience](./docs/gifs/ux-chatbot-experience.gif)

The chatbot experience flow demonstrates a seamless conversational interface that begins once the agent runtime and specific endpoint are configured. Users then interact with an empty chat interface where they can submit natural language requests. Upon submission, the agent acknowledges the request and communicates its understanding of the task while indicating which specialized agent or tool it will deploy to process the request—streaming tokens in real-time to provide immediate feedback. The system then generates and displays comprehensive, structured output such as formatted quiz questions with multiple options, answers, and detailed explanations. Finally, the interface allows users to view and manage their session history through a dedicated sessions panel, where all past interactions are logged with metadata including timestamps, agent runtime information, and endpoint details for full transparency and auditability.

### Agent Factory

![Agent Factory](./docs/gifs/ux-agent-factory-experience.gif)

The AgentCore Runtime Manager configuration flow provides a comprehensive, step-by-step guided experience for creating and deploying AgentCore runtimes. Users begin by accessing the AgentCore Manager and initiating a new runtime endpoint creation, which opens a multi-step wizard. The Basic Configuration step allows users to define agent identity, provide detailed instructions, and select a conversation manager interface. The Model Configuration step enables selection of the underlying language model and fine-tuning of generation parameters to control output behavior. The Tools Configuration step permits users to define and configure specialized tools—such as sub-agent invocation tools. The Knowledge Bases configuration step allows administrators to optionally attach domain-specific knowledge bases to the agent.The flow culminates in a Review step before deployment, and all configured agents are then listed in the AgentCore Runtime Manager with full visibility into agent names, runtime IDs, version numbers, and qualifiers.

Upon review and confirmation, clicking "Create Runtime" initiates the endpoint deployment process. Once deployed, the newly created agent appears in the AgentCore Runtime Manager list with full metadata visibility including agent name, unique runtime ID, version count, and information that maps qualifiers (endpoint names) to version. Users can search, filter, and manage multiple agents from this centralized dashboard, with options to create new versions, tag versions, set favorites, view details, or delete agents. This complete flow ensures administrators have full control over agent lifecycle management from configuration through deployment and ongoing operations management.

## Dive Deeper

- [API Reference](./docs/src/api.md)
- [Expanding AI Tools](./docs/src/expanding-ai-tools.md)
- [How to Deploy](./docs/src/how-to-deploy.md)
- [Knowledge Base Management](./docs/src/kb-management.md)
- [Development Guide](./docs/src/development-guide.md)
- [Agent Factory](./docs/src/agent-factory.md)
- [Agent Event Architecture](./docs/src/token-streaming-architecture.md)

## Optional Features

The accelerator supports flexible deployment configurations. The **Knowledge Base** feature (document processing and RAG capabilities) is optional and can be disabled by omitting `knowledgeBaseParameters` and `dataProcessingParameters` from the configuration file. This enables lighter deployments focused only on agent management when RAG is not needed. See [How to Deploy](./docs/src/how-to-deploy.md#deployment-scenarios) for details.

## How to Get Started

1. **Install required packages**: Run `npm install`
2. **Configure features** *(optional)*: Create `bin/config.yaml` to customize deployment (see [How to Deploy](./docs/src/how-to-deploy.md))
3. **Deploy Infrastructure**: Run either `make deploy` or `make deploy-finch` to deploy the CDK stack with Docker or Finch, respectively
4. **Create User**: Add a user to the Cognito User Pool (<environment-prefix>-logos-userPool) via AWS Console
5. **Access Application**: Open the web application using the URL from CDK deployment outputs
6. **Configure Agent**: Use the Agent Factory to create and configure your first AgentCore runtime
7. **Test & Chat**: Interact with your agent through the chatbot interface
8. **Iterate**: Refine agent settings, add tools, and redeploy as needed

## How to Contribute

- **Repository**: Use the [Gitlab Ultimate version of the repository](https://code.aws.dev/proserve/genaiid/reusable-assets/agentic-chatbot-accelerator) to open merge requests or issues
- **Bug Reports & Feature Requests**: Create issues in GitLab for bugs or new feature proposals
- **Project Planning**: Review the [Asana board](https://app.asana.com/1/8442528107068/project/1209123769819597/task/1211718806125023) for current priorities and roadmap
- **Security Scan**: Run ASH (Automated Security Helper) scan before opening a merge request for review
- **Major Changes**: Propose a design document before implementing significant features or architectural changes

## Team

- Paolo Irrera (pirrera@)
- Ovidiu Iacoboaiea (oviacob@)
- Romain Besombes (rbesomb@)
- Deniz Yilmaz (dyilma@)
