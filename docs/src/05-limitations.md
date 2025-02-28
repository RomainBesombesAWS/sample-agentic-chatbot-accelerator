# Known Limitations

## Focused Scope: Knowledge Base Implementation

The project deliberately concentrates on Retrieval-Augmented Generation (RAG) without incorporating agent-based functionalities. While knowledge bases often serve as foundational components in agent-powered platforms, this focused approach was strategically chosen for several reasons:

### Strategic Design Decisions

1. **Knowledge Base Optimization**
      - Enables dedicated focus on knowledge base configuration optimization
      - Facilitates scientific approach to performance tuning
      - Creates a robust foundation for potential agent integration
      - Allows thorough validation of retrieval and generation capabilities

2. **Project Manageability**
      - Maintains clear project boundaries
      - Ensures sustainable long-term maintenance
      - Reduces complexity in implementation and testing
      - Enables faster iteration and improvement cycles

### Design Philosophy

Rather than viewing this as a limitation, it represents a deliberate architectural choice that:

- Prioritizes excellence in core RAG functionality
- Establishes a solid foundation for future extensions
- Ensures reliability and maintainability
- Provides a clear path for integration with agent-based systems

> **Note**: The focused scope allows users to optimize their knowledge base implementation before potentially incorporating it into more complex agent-based architectures.

## Configuration

Current configuration management relies on a [CLI tool](../../scripts/create_inference_configuration.py), which, while functional, presents certain usability challenges. Users might inadvertently introduce errors, such as referencing knowledge base IDs that don't align with CDK-deployed resources, potentially causing IAM permission issues. A planned enhancement includes implementing a guided, multi-page configuration wizard to mitigate these risks and improve user experience.

## Metadata

The current implementation lacks several metadata-related capabilities:

- Query-time metadata filtering
- Support for [auto-generated query filters](https://aws.amazon.com/about-aws/whats-new/2024/12/amazon-bedrock-knowledge-bases-auto-generated-query-filters-improved-retrieval/)

These features remain unimplemented primarily due to prioritization decisions and the absence of suitable test datasets combining both documents and metadata. Future releases will address these capabilities as development progresses.

## Data Source and Knowledge Base Management

The current version requires users to interact with the AWS Management Console for certain data source operations, such as document uploads to S3. This dependency on console access creates a reliance on administrative privileges, potentially limiting the user experience for those seeking full knowledge base customization. Additionally, users cannot create knowledge bases directly from the application to experiment with various inference configurations, including:

- Embedding model selection
- Chunking strategy optimization
- Text parsing methodology

These limitations are acknowledged and scheduled for resolution in upcoming releases to provide a more seamless, self-service experience.