# Welcome to your CDK TypeScript project

This project provides a comprehensive starter kit for developing serverless architectures focused on generative AI applications. It demonstrates the implementation of:

- Infrastructure as Code using TypeScript CDK
- Backend services utilizing SNS, SQS, and Python Lambda functions
- GraphQL API integration
- React-based frontend development

Designed to accelerate technology adoption, this template streamlines the implementation of modern cloud-native solutions. Whether you're working on customer engagements or developing reusable assets, this project offers a solid foundation to build upon. If this aligns with your needs, feel free to fork the repository, give it a star, and begin your development journey.

## Documentation Setup

The project documentation is located in the [docs folder](./docs/) and can be compiled into a static website. Follow these steps to set up and view the documentation locally:

1. Install the uv package manager by following the [installation guide](https://docs.astral.sh/uv/getting-started/installation/)
2. Initialize the Python virtual environment by running `make init-python-env`. Skip this step if you already have a Python environment configured.
3. Install dependencies by running `make install-main`.  Skip this step if dependencies are already installed.
4. Build the documentation by running `make build-doc`.
5. Start the local documentation server by running `make serve-doc`. This will launch a local MkDocs server to view the documentation website.

## Useful commands

The following commands are essential for development and deployment:

- GraphQL Components
  - `npm run gen` Generate/update GraphQL components

- AWS CDK Operations
  - `npx cdk deploy` Deploy stack to your default AWS account/region
  - `npx cdk diff` View differences between deployed and local stack
  - `npx cdk synth` Generate CloudFormation template from CDK code

A complete guide on how to deploy the stack can be found in the project documentation.

## Acknowledgements

This project draws significant inspiration from the [aws-genai-llm-chatbot](https://github.com/aws-samples/aws-genai-llm-chatbot/tree/main) project, particularly in its user interface design. We extend our sincere gratitude to its authors and maintainers for their excellent work.

If you find this project valuable, please consider showing your appreciation by starring both this repository and the original aws-genai-llm-chatbot project.

## Team

Core:

- Paolo Irrera (@pirrera)
