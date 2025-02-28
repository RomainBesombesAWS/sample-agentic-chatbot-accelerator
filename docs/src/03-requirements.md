# Requirements to run the application

## Preparing the Data Source

While the CDK stack automatically provisions all necessary components for Bedrock Knowledge Bases inference, including:

- S3 bucket for document storage
- Configured S3 data source
- Knowledge base instance
- OpenSearch serverless collection

Users must manually populate and synchronize the knowledge base. Follow these steps to initialize your data source:

1. **Locate the Data Bucket**
      - Find the bucket with the naming pattern: `dev-logosstack-data-<AWS REGION>-<ACCOUNT ID>`

2. **Upload Documents**
      - Create an `inputs` folder in the bucket
      - Upload your documents to this prefix
      - This action automatically triggers the document processing pipeline described in [Document Processing Pipeline](./02-architecture.md#document-processing-pipeline)

3. **Monitor Processing**
      - Track Step Functions executions to ensure successful document processing
      - Verify documents are properly transformed and stored

4. **Synchronize Knowledge Base**
      - Initiate synchronization of the `dev-logosstack-defaultDataSource` data source
      - This process will generate chunks and embeddings for your documents

> **Note**: Document processing and synchronization are separate operations. Ensure processing is complete before initiating synchronization.

## Bedrock Model Access


Before using the application, ensure you have enabled access to the required Amazon Bedrock foundation models through the AWS Console. Access is needed for:

- Embedding generation
- Response generation
- Content reranking

Note that:

- Model access must be explicitly granted in your AWS account
- Configurations referencing unauthorized models will result in runtime errors
- Model access can be managed through the Amazon Bedrock console under "Model access"

> **Warning**: Verify model access permissions before deploying configurations to avoid service interruptions. Different AWS regions may have different model availability. For example, reranking is only available in us-west-2 as of today.