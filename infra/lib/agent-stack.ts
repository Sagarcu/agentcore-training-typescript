import { join } from "node:path";
import {
  Stack, CfnOutput, Fn, ArnFormat,
  aws_bedrockagentcore as agentcore,
  aws_iam as iam,
  aws_s3_assets as assets,
  type StackProps,
} from "aws-cdk-lib";
import type { Construct } from "constructs";

interface ClippyStackProps extends StackProps {
  stackName: string;
  bedrockModelId: string;
}

export class ClippyStack extends Stack {
  constructor(scope: Construct, id: string, props: ClippyStackProps) {
    super(scope, id, { ...props, stackName: `agentcore-training-${props.stackName}-agent` });
    if (!/^(?:(?:eu|us|apac|global)\.)?[a-z0-9-]+\.[a-z0-9.:-]+$/.test(props.bedrockModelId)) {
      throw new Error("bedrockModelId must be a foundation model ID or system inference profile ID, not an ARN.");
    }
    const agentName = props.stackName.replaceAll("-", "_");
    const agentCoreService = new iam.ServicePrincipal("bedrock-agentcore.amazonaws.com", {
      conditions: {
        StringEquals: { "aws:SourceAccount": this.account },
        ArnLike: { "aws:SourceArn": this.formatArn({ service: "bedrock-agentcore", resource: "*" }) },
      },
    });

    // The Runtime assumes this role. Everything Clippy does on AWS at runtime needs a permission here.
    const runtimeRole = new iam.Role(this, "RuntimeRole", { assumedBy: agentCoreService });
    // TODO(assignment-1): Clippy runs, but which AWS service does he call to think of an answer?
    // Clippy gets no permission for that yet. Read the Runtime logs in CloudWatch to find the exact action.

    const artifact = new assets.Asset(this, "RuntimeCode", {
      path: join(process.cwd(), "build", "agent"),
    });
    artifact.grantRead(runtimeRole);
    runtimeRole.addToPolicy(new iam.PolicyStatement({
      actions: ["logs:DescribeLogStreams", "logs:CreateLogGroup"],
      resources: [this.formatArn({ service: "logs", resource: "log-group", resourceName: "/aws/bedrock-agentcore/runtimes/*", arnFormat: ArnFormat.COLON_RESOURCE_NAME })],
    }));
    runtimeRole.addToPolicy(new iam.PolicyStatement({
      actions: ["logs:CreateLogStream", "logs:PutLogEvents"],
      resources: [this.formatArn({ service: "logs", resource: "log-group", resourceName: "/aws/bedrock-agentcore/runtimes/*:log-stream:*", arnFormat: ArnFormat.COLON_RESOURCE_NAME })],
    }));
    runtimeRole.addToPolicy(new iam.PolicyStatement({
      actions: ["logs:DescribeLogGroups"],
      resources: [this.formatArn({ service: "logs", resource: "log-group", resourceName: "*", arnFormat: ArnFormat.COLON_RESOURCE_NAME })],
    }));
    runtimeRole.addToPolicy(new iam.PolicyStatement({
      actions: ["logs:PutResourcePolicy"],
      resources: [this.formatArn({ service: "logs", resource: "log-group", resourceName: `/aws/bedrock-agentcore/runtimes/${agentName}-*`, arnFormat: ArnFormat.COLON_RESOURCE_NAME })],
    }));

    const runtime = new agentcore.CfnRuntime(this, "Runtime", {
      agentRuntimeName: agentName,
      agentRuntimeArtifact: {
        codeConfiguration: {
          code: { s3: { bucket: artifact.s3BucketName, prefix: artifact.s3ObjectKey } },
          runtime: "NODE_22",
          entryPoint: ["server.js"],
        },
      },
      networkConfiguration: { networkMode: "PUBLIC" },
      roleArn: runtimeRole.roleArn,
      protocolConfiguration: "HTTP",
      lifecycleConfiguration: { idleRuntimeSessionTimeout: 300, maxLifetime: 1800 },
      environmentVariables: {
        TRAINING_REGION: this.region,
        BEDROCK_MODEL_ID: props.bedrockModelId,
      },
    });
    runtime.node.addDependency(runtimeRole);

    // TODO(assignment-1): The Runtime is deployed, but `npm run invoke` cannot reach it yet.
    // Callers do not invoke a Runtime directly: they use a named endpoint (the "qualifier") that points to a Runtime version.
    // Which endpoint name does the InvocationUrl below expect? Does this stack create it?

    new CfnOutput(this, "RuntimeArn", { value: runtime.attrAgentRuntimeArn });
    new CfnOutput(this, "Region", { value: this.region });
    new CfnOutput(this, "BedrockModelId", { value: props.bedrockModelId });
    // The ARN is only known after deployment, so CloudFormation must URL-encode it.
    const encodedRuntimeArn = Fn.join("%2F", Fn.split("/", Fn.join("%3A", Fn.split(":", runtime.attrAgentRuntimeArn))));
    new CfnOutput(this, "InvocationUrl", {
      value: `https://bedrock-agentcore.${this.region}.${this.urlSuffix}/runtimes/${encodedRuntimeArn}/invocations?qualifier=training`,
      description: "Use npm run invoke: this endpoint requires AWS SigV4 authentication, not a browser GET.",
    });
    new CfnOutput(this, "InvokePolicy", {
      value: this.toJsonString({
        Version: "2012-10-17",
        Statement: [{
          Effect: "Allow",
          Action: ["bedrock-agentcore:InvokeAgentRuntime"],
          Resource: [runtime.attrAgentRuntimeArn, `${runtime.attrAgentRuntimeArn}/*`],
        }],
      }),
    });
  }
}
