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

### Subscriptions

The API supports real-time message delivery through the `receiveMessages` subscription, which:

- Establishes WebSocket connections for instant message delivery
- Utilizes the `@aws_subscribe` directive to listen for `publishResponse` mutation events
- Implements `@aws_cognito_user_pools` directive for secure, authenticated connections
- Enables immediate client-side updates for streaming tokens and complete responses

This subscription architecture is optimized for real-time chat applications, ensuring secure and efficient message delivery while maintaining session persistence.
