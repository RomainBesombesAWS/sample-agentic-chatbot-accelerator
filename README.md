# Logos

The Logos Project is a web application deployment solution that utilizes Infrastructure as Code (CDK) to enable engineers and scientists to rapidly build and deploy agentic chatbots. Built on AWS Strands Agents as the agentic framework and Amazon Bedrock Knowledge Bases as the retrieval augmented generation (RAG) engine, this solution provides pre-configured templates and automated deployment pipelines that streamline the development of agentic solutions.

## Architecture

![Logos Architecture](./docs/imgs/02-architecture/architecture.png)

## How to Get Started

**Note**: Replace `<PREFIX>` with your stack prefix, `<REGION>` with your AWS region, and `<ACCOUNT-ID>` with your AWS account ID throughout these steps.

Follow these steps in order:

1. Create a file named `config.json` under `bin/` folder. You can use the JSON in [docs/src/08-manage-configurations.md](./docs/src/08-manage-configurations.md#cdk-stack-configuration) as a starting example.

2. Customize the content of the configuration at your convenience. For example, you might want to:
   - Change the description of the default knowledge base `knowledgeBaseParameters.default.description` to reflect the content of the documents that you want to retrieve from
   - Define a set of `PredefinedQuestion`
   - Update the list of Amazon Bedrock supported models, i.e. `SupportedModels`
   - (Optional) If you want to use Amazon Bedrock Agent, update the instructions of the default agent `agentParameters.default.instruction`

3. Deploy the CDK stack

4. Go to your AWS console in the region where you deployed the stack, and add users to the Cognito User Pool named `<PREFIX>-logosstack-userPool`

5. Login into the web application by connecting to the web app URL. Find this URL in the CDK outputs under a name starting with `UserInterfacePublicWebsiteUserInterfaceDomainName`

6. (Optional) If you want to use the knowledge base, upload documents into the data source from either:
   - The web application (`Document Manager` tab)
   - (OR) By directly uploading documents to the S3 bucket `<PREFIX>-logosstack-data-<REGION>-<ACCOUNT-ID>/inputs`

7. (Optional) If you want to use AWS Strands Agents, in the web application go to the `Agent Manager` tab and click on `New Agent`. Configuration for AWS Strands Agents is not yet configurable at deployment time.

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
  - `make deploy-finch PROFILE=<YOUR AWS PROFILE>` if you want to use Finch instead of Docker

For detailed deployment instructions, refer to the [deployment guide](docs/src/annex/a-how-to-deploy.md) in our project documentation.

## Note

If you want to reuse the same technical stack of this project for other assets, refer to our serverless starter pack template at [serverless starter pack](https://gitlab.aws.dev/genaiic-reusable-assets/demo-artifacts/serverless-starter-pack).

## Team

Core:

- Paolo Irrera (pirrera@)
- Ovidiu Iacoboaiea (oviacob@)
- Romain Besombes (rbesomb@)
