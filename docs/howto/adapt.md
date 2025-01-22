# Customization Guidelines

Note: This section will be enhanced based on future experiences from asset creation and engagement deliverables derived from this repository. However, here are the key areas for customization:

- The core generative AI functionality is located in:
    - [genai-core library](../../lib/shared/layers/python-sdk/)
    - [genai-interface component](../../lib/genai-interface/)

Modify these components to customize your generative AI application's logic.


- While the basic messaging pattern (send query, publish response, receive message) is reusable, you may need to adapt the API for specific use cases. This involves modifying:
    - [API Schema](../../lib/api/schema/schema.graphql)
    - [Resolvers](../../lib/api/functions/resolvers/)
    - [HTTP API Handlers](../../lib/api/functions/http-api-handler/)
    - Client-side API calls in the user interface


- The repository includes reusable UI components, but you'll likely need to extend them for your specific needs. Consider using [Cloudscape](https://cloudscape.design/), a design system for building interfaces that match the AWS Console's look and feel.
