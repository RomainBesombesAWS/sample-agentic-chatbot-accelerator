import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Shared } from "./shared";
import { NagSuppressions } from "cdk-nag";

export class ServerlessStarterPackStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Parameters
    const architectureParam = new cdk.CfnParameter(this, "LambdaArchitecture", {
      type: "String",
      default: "x86_64",
      allowedValues: ["x86_64", "arm64"],
      description: "The Lambda function architecture (x86_64 or arm64)",
    });

    const lambdaArchitecture =
      architectureParam.valueAsString === "arm64"
        ? lambda.Architecture.ARM_64
        : lambda.Architecture.X86_64;
    process.env.DOCKER_DEFAULT_PLATFORM = lambdaArchitecture.dockerPlatform;

    const shared = new Shared(this, "Shared", lambdaArchitecture);

    // TODO: instantiate genai-construct that uses Lambda layer. Example, from other project:
    // const genaiLambdas = new Chatbot(this, "GenAI-Backend", {
    //   s3Bucket: bucket,
    //   shared: shared,
    // });

    // TODO: Suppressing CDK-NAG errors. Example:
    // NagSuppressions.addResourceSuppressionsByPath(
    //   this,
    //   [
    //     `/${this.stackName}/GenAI-Backend/Initialize-Chat/ServiceRole/Resource`,
    //     `/${this.stackName}/GenAI-Backend/Initialize-Chat/ServiceRole/DefaultPolicy/Resource`,
    //     `/${this.stackName}/GenAI-Backend/Converse/ServiceRole/Resource`,
    //     `/${this.stackName}/GenAI-Backend/Converse/ServiceRole/DefaultPolicy/Resource`,
    //     `/${this.stackName}/LogRetentionaae0aa3c5b4d4f87b02d85b201efdd8a/ServiceRole/Resource`,
    //     `/${this.stackName}/LogRetentionaae0aa3c5b4d4f87b02d85b201efdd8a/ServiceRole/DefaultPolicy/Resource`,
    //   ],
    //   [
    //     {
    //       id: "AwsSolutions-IAM4",
    //       reason: "IAM role implicitly created by CDK.",
    //     },
    //     {
    //       id: "AwsSolutions-IAM5",
    //       reason: "IAM role implicitly created by CDK.",
    //     },
    //   ]
    // );
  }
}
