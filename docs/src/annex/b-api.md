# API

AWS AppSync's GraphQL implementation requires a well-defined [schema](../../lib/api/schema/schema.graphql) that specifies all API operations (queries, mutations, and subscriptions) along with their associated types. This schema-first approach ensures clear contract between the client and server. Below is a detailed breakdown of the API components.

## Queries

The following read operations are available through the GraphQL API:

- `listSessions`: Retrieves all conversation threads associated with a specific user from the DynamoDB sessions table. Each session represents a distinct conversation context.
- `getSession`: Fetches detailed information for a single conversation session by its unique identifier.
- `getPresignedUrl`: Generates temporary authenticated access URLs for S3 objects. Parameters include: S3 URI of the object (required), and the page number for paginated content (optional). The presigned URLs expire after 10 minutes and are regenerated on-demand when users access source links.
- `getData` Get data from file on S3.
- `listConfigurations`: Returns both user-specific custom configurations and globally shared configurations available across all users.
- `listKnowledgeBases`: Retrieves all Knowledge Bases associated with the Logos stack
- `listDataSources`: Retrieves all S3 Data Sources connected to a specified Knowledge Base
- `listDocuments`: Retrieves all documents within a specified S3 Data Source
- `getInputPrefix`: Returns the S3 bucket prefix where documents should be uploaded for a given Data Source. Documents uploaded to this location automatically trigger the ingestion pipeline
- `checkOnProcessStarted`: Verifies if the data processing pipeline has initiated
- `checkOnProcessCompleted`: Verifies if the data processing pipeline has finished
- `checkOnDocumentsRemoved`: Confirms whether requested documents were successfully deleted
- `checkOnSyncInProgress`: Verifies if a Knowledge Base synchronization operation is currently running
- `getResultsAthena` Get Amazon Athena query results (paginated).
- `getDocumentMetadata` Get the metadata associated with a processed document

**Authentication Note**: All API operations require valid Amazon Cognito authentication tokens. Unauthenticated requests will be rejected.


## Mutations

The following write operations are available through the GraphQL API:

- `sendQuery`: Initiates answer generation by dispatching user queries to the SNS message broker.
- `deleteUserSessions`: Performs a bulk deletion of all sessions associated with a specific user from the DynamoDB sessions table.
- `deleteSession`: Removes a single specified session from the system.
- `publishResponse`: Handles the publication of model-generated content in two modes: 1) **Streaming Tokens**: Directly published to the API for real-time streaming; 2) **Complete Responses**: Routed through the message broker and outbound queue for guaranteed delivery. This mutation uses `aws_iam` authorization and is exclusively called by backend Lambda functions. The dual-path approach ensures optimal streaming performance while maintaining fault tolerance for final responses.
- `createConfiguration`: Establishes user-specific custom configurations for Bedrock Knowledge Base. These configurations are private and accessible only to the creating user.
- `deleteConfiguration`: Removes custom configurations. Protected shared configurations cannot be deleted through this mutation.
- `publishFeedback`: Submits feedback for a specific message within a session. The target message must exist in the DynamoDB sessions table
- `deleteDocument`: Removes a specified document from a Knowledge Base

- `getPredefinedQuestions`: Get a list of predefined questions.
- `updateMetadata` Update metadata associated with a document.
- `batchUpdateMetadata` Update metadata associated to multiple documents at the same time by parsing those from a JSONL file.

## Subscriptions

The API supports real-time message delivery through the `receiveMessages` subscription, which:

- Establishes WebSocket connections for instant message delivery
- Utilizes the `@aws_subscribe` directive to listen for `publishResponse` mutation events
- Implements `@aws_cognito_user_pools` directive for secure, authenticated connections
- Enables immediate client-side updates for streaming tokens and complete responses

This subscription architecture is optimized for real-time chat applications, ensuring secure and efficient message delivery while maintaining session persistence.
