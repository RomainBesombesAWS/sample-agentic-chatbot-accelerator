# Logos

The Logos Project is a web application deployment solution that utilizes Infrastructure as Code (CDK) to enable engineers and scientists to rapidly build and deploy agentic chatbots. Built on AWS Strands Agents as the agentic framework and Amazon Bedrock Knowledge Bases as the retrieval augmented generation (RAG) engine, this solution provides pre-configured templates and automated deployment pipelines that streamline the development of agentic solutions.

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

For detailed deployment instructions, refer to the [deployment guide](docs/src/annex/a-how-to-deploy.md) in our project documentation.

## Note

If you want to reuse the same technical stack of this project for other assets, refer to our serverless starter pack template at [serverless starter pack](https://gitlab.aws.dev/genaiic-reusable-assets/demo-artifacts/serverless-starter-pack).

## Team

Core:

- Paolo Irrera (pirrera@)
- Ovidiu Iacoboaiea (oviacob@)
