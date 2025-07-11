# Requirements to run the application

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
