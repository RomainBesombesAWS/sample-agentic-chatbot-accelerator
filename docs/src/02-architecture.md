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


### Mutations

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

### Subscriptions

The API supports real-time message delivery through the `receiveMessages` subscription, which:

- Establishes WebSocket connections for instant message delivery
- Utilizes the `@aws_subscribe` directive to listen for `publishResponse` mutation events
- Implements `@aws_cognito_user_pools` directive for secure, authenticated connections
- Enables immediate client-side updates for streaming tokens and complete responses

This subscription architecture is optimized for real-time chat applications, ensuring secure and efficient message delivery while maintaining session persistence.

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
