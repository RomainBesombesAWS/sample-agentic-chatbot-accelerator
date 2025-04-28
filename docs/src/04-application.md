# Web Application Overview

## Interactive Playground Interface

<figure id="fig-playground" style="text-align: center;">
  <img src="../imgs/04-application/playground-overview.png" alt="app-playground" style="max-width: 95%;">
  <figcaption>Figure 3: Playground page.</figcaption>
</figure>


[Figure 3](#fig-playground) illustrates the main interface, the _playground_ page, where users interact with the knowledge base-augmented large language model. The interface comprises several key components:

1. **Configuration Selector**
      - Mandatory selection of inference configuration before interaction
      - Configuration remains fixed throughout the session
      - Chat functionality is disabled until configuration is selected

2. **Query Input**
      - Located in the "Ask a question" bar
      - Triggers the `sendQuery` mutation upon submission
      - Input becomes disabled when:
        - No configuration is selected
        - Model is actively generating a response

3. **User Messages**
      - Displayed with user initials (first two characters of authenticated email)
      - Clearly distinguishes user inputs in the conversation flow

4. **Model Responses**
      - Real-time token streaming
      - Accompanied by the generative AI Cloudscape logo
      - Provides immediate visual feedback during generation

5. **Source References**
      - Expandable section containing reference materials
      - Features:
        - Direct links to source documents (web pages or S3 presigned URLs)
        - Contextual chunks used for response generation

6. **Session Management**
      - "New Thread" button for starting fresh conversations
      - Maintains separate conversation contexts

> **Note**: Version `1.2.0` includes the following UI enhancements:
>
> - Repositioned "New Thread" button to the right side of the configuration selector
> - Added voice input capability:
>   - New "Microphone" button for voice recording
>   - Requires browser microphone permission
> - Introduced a response action bar with:
>   - Feedback options (thumbs up/down with optional text input)
>   - Copy to clipboard functionality
>   - Text-to-speech playback using Amazon Polly
> - Added sync status indicator:
>   - Displays a notification when Knowledge Base synchronization is in progress
>   - Informs users to wait until sync completes before using the chatbot


## Session Management Interface

<figure id="fig-sessions" style="text-align: center;">
  <img src="../imgs/04-application/session-page.png" alt="app-sessions" style="max-width: 95%;">
  <figcaption>Figure 4: Sessions page.</figcaption>
</figure>


[Figure 4](#fig-sessions) displays the user-specific conversation history interface, providing a personalized view of past interactions. Users can only access their own conversations, ensuring data privacy and security.

The session history table (1) includes:

- **Conversation Title**: Displays the initial user query
    - Interactive: Click to resume the conversation
    - Serves as a quick reference for conversation context
- **Timestamp**: Records the conversation initiation time
- **Configuration**: Shows the inference configuration used for the session

The control panel (2) provides essential session management functions:

- **Session Controls**
     - Create new sessions
     - Refresh conversation list

- **Deletion Options**
     - Selective deletion of marked sessions
     - Bulk deletion of all user sessions

> **Note**: All session management operations are scoped to the authenticated user, maintaining strict isolation between different users' conversation histories.

## Configuration Management Interface

<figure id="fig-configurations" style="text-align: center;">
  <img src="../imgs/04-application/configuration-page.png" alt="app-configurations" style="max-width: 95%;">
  <figcaption>Figure 5: Configurations page.</figcaption>
</figure>


[Figure 5](#fig-configurations) presents the configuration management interface, where users can view and manage inference configurations.

The main table (1) displays configurations with the following attributes:

- **Name**: Unique identifier for each configuration
- **Type**: Configuration classification
    - `custom`: User-specific configurations
    - `default`: Shared configurations available to all users
- **Actions** (4): Available operations
    - View configuration details
    - Delete configuration (custom configurations only)

A dedicated filter bar (2) enables users to filter configurations by type.

The management toolbar (3) provides the following functions:

- **Creation**: Add new custom configurations
- **Refresh**: Update configuration list
- **View**: Examine selected configuration details
- **Delete**: Remove custom configurations
  > **Note**: The delete function is automatically disabled for default configurations to prevent unauthorized removal of shared resources

It is also worth mentioning that:

- Custom configurations are private to the creating user
- Default configurations are protected and accessible to all users
- Modification rights are restricted based on configuration type

## Document Management Page

<figure id="fig-doc-manager" style="text-align: center;">
  <img src="../imgs/04-application/doc-manager-page.png" alt="app-doc-manager" style="max-width: 95%;">
  <figcaption>Figure 6: Document manager page.</figcaption>
</figure>

The document management workflow consists of the following steps:

1. Select a Knowledge Base
2. Choose the associated Data Sources
3. View the list of documents from the selected Data Source
4. Use the action bar to manage documents:
   - Upload documents:
     - Adds new documents to the Data Source
     - Initiates the data processing pipeline
     - Triggers Knowledge Base synchronization
     - Note: Processing time varies based on document volume
   - Refresh document list:
     - Updates the current view with latest changes
   - Metadata batch upload (not showing in the screenshot because added after version 1.3.0):
     - Update metadata associated with multiple documents
     - User has to upload a JSONL file where each line is a JSON composed of:
       - Document ID, that is the identifier which corresponds to the document as generated by the processing pipeline
       - The metadata values.
       - An example of line is: `{"documentId": "554a30e1-dc599463-aee2c614-bddf880a", "metadata": {"filename": "microservices-on-aws.pdf", "services": ["AWS Lambda"]}}`
       - This will trigger a synchronization of the Knowledge base where the document is located.
   - View Metadata (not showing in the screenshot because added after version 1.3.0):
     - User can view the metadata associated with a document.
     - User can optionally update the metadata values.
     - User will have to manually sync the knowledge base, from the `Knowledge Base Manager` page, for those changes to be taken into account.
   - Delete selected documents:
     - Removes chosen documents
     - Triggers data processing and synchronization
     - Generally completes faster than document uploads
