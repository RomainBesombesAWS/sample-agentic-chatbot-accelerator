# Welcome to your CDK TypeScript project

This project serves as starting pack for building serverless architectures that rely on Amazon Bedrock.

The `cdk.json` file tells the CDK Toolkit how to execute your app.

## Useful commands

* `npm run build`   compile typescript to js
* `npm run watch`   watch for changes and compile
* `npm run test`    perform the jest unit tests
* `npx cdk deploy`  deploy this stack to your default AWS account/region
* `npx cdk diff`    compare deployed stack with current state
* `npx cdk synth`   emits the synthesized CloudFormation template

## Project Documentation

Run the following command to setup the environment that generates the documentation:
```bash
$ make install-doc-requirements
```

Then, run the following command to visualize the documentation in a browser:
```bash
$ make serve-doc
```