import { join } from "node:path";
import {
  Stack, CfnOutput, Fn, ArnFormat, RemovalPolicy,
  aws_bedrockagentcore as agentcore,
  aws_iam as iam,
  aws_logs as logs,
  aws_s3_assets as assets,
  type StackProps,
} from "aws-cdk-lib";
import type { Construct } from "constructs";
import { runtimeEndpointName, taskboardTargetName } from "../../shared/contracts.js";
import { taskboardToolSchema } from "./taskboard-tools.js";

interface ClippyStackProps extends StackProps {
  stackName: string;
  bedrockModelId: string;
  taskboardFunctionArn: string;
}

export class ClippyStack extends Stack {
  constructor(scope: Construct, id: string, props: ClippyStackProps) {
    super(scope, id, {
      description: "Clippy Ultra agent for the AWS Bedrock AgentCore Training.",
      ...props,
      stackName: `agentcore-training-${props.stackName}-agent`,
    });
    if (!/^(?:(?:eu|us|apac|global)\.)?[a-z0-9-]+\.[a-z0-9.:-]+$/.test(props.bedrockModelId)) {
      throw new Error("bedrockModelId must be a foundation model ID or system inference profile ID, not an ARN.");
    }
    // Runtime names may contain letters, digits and underscores, but no hyphens.
    const agentName = props.stackName.replaceAll("-", "_");
    // Who may assume the Runtime role: only the AgentCore service, and only on behalf of this account.
    // The conditions stop AgentCore resources in other accounts from borrowing this role ("confused deputy").
    const agentCoreService = new iam.ServicePrincipal("bedrock-agentcore.amazonaws.com", {
      conditions: {
        StringEquals: { "aws:SourceAccount": this.account },
        ArnLike: { "aws:SourceArn": this.formatArn({ service: "bedrock-agentcore", resource: "*" }) },
      },
    });

    // The Runtime assumes this role. Everything Clippy does on AWS at runtime needs a permission here.
    const runtimeRole = new iam.Role(this, "RuntimeRole", { assumedBy: agentCoreService });

    // Allows Clippy to stream answers from the model. The model ID is a cross-Region inference profile
    // (eu.amazon.nova-pro-v1:0), which can route to the foundation model in several EU Regions.
    const bedrockPolicy = new iam.PolicyStatement({
      actions: ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
      resources: [
        `arn:aws:bedrock:${this.region}:${this.account}:inference-profile/${props.bedrockModelId}`,
        `arn:aws:bedrock:*::foundation-model/${props.bedrockModelId.replace(/^(eu|us|apac|global)\./, "")}`,
      ],
    });
    runtimeRole.addToPolicy(bedrockPolicy);

    // The Gateway gives Clippy "hands": it offers existing systems, such as the taskboard Lambda, as MCP tools.
    // - Inbound (who may call the Gateway): AWS_IAM, so callers sign requests with their IAM role, like Clippy does.
    // - Outbound (how the Gateway calls a tool): with its own role, which needs permission to invoke the Lambda.
    const gatewayRole = new iam.Role(this, "GatewayRole", { assumedBy: agentCoreService });
    gatewayRole.addToPolicy(new iam.PolicyStatement({
      actions: ["lambda:InvokeFunction"],
      resources: [props.taskboardFunctionArn],
    }));
    const gateway = new agentcore.CfnGateway(this, "Gateway", {
      name: `${props.stackName}-gateway`,
      authorizerType: "AWS_IAM",
      protocolType: "MCP",
      roleArn: gatewayRole.roleArn,
      protocolConfiguration: { mcp: { supportedVersions: ["2025-03-26"] } },
    });
    gateway.node.addDependency(gatewayRole);
    // Clippy may call this Gateway, and only this one.
    runtimeRole.addToPolicy(new iam.PolicyStatement({
      actions: ["bedrock-agentcore:InvokeGateway"],
      resources: [gateway.attrGatewayArn],
    }));

    // A target connects an existing system to the Gateway. This one offers the taskboard Lambda as MCP tools,
    // named "<target name>___<tool name>" (for example taskboard___get_ticket). The Gateway invokes the Lambda
    // with its own role (GATEWAY_IAM_ROLE) and passes the tool name along, so one Lambda can serve several tools.
    const target = new agentcore.CfnGatewayTarget(this, "TaskboardTarget", {
      name: taskboardTargetName,
      gatewayIdentifier: gateway.attrGatewayIdentifier,
      credentialProviderConfigurations: [{ credentialProviderType: "GATEWAY_IAM_ROLE" }],
      targetConfiguration: {
        mcp: {
          lambda: {
            lambdaArn: props.taskboardFunctionArn,
            toolSchema: { inlinePayload: taskboardToolSchema },
          },
        },
      },
    });
    target.node.addDependency(gatewayRole);

    // AgentCore Memory stores Clippy's working agreements per group, so he still knows them in a new conversation.
    // Short-term memory events expire after 30 days.
    const memory = new agentcore.CfnMemory(this, "Memory", {
      name: `${agentName}_memory`,
      eventExpiryDuration: 30,
      description: "Clippy working agreements, persisted per group across Runtime sessions.",
    });
    // Clippy may save (CreateEvent) and read (ListEvents) events in this Memory only.
    runtimeRole.addToPolicy(new iam.PolicyStatement({
      actions: ["bedrock-agentcore:CreateEvent", "bedrock-agentcore:ListEvents"],
      resources: [memory.attrMemoryArn],
    }));

    // An asset is a local file or folder that CDK uploads to AWS during deployment. Here it is the bundled agent
    // code (build/agent, produced by `npm run build`): CDK zips it and uploads it to the CDK bootstrap S3 bucket.
    // The zip is named after a hash of its contents, so every code change results in a new upload.
    const artifact = new assets.Asset(this, "RuntimeCode", {
      path: join(process.cwd(), "build", "agent"),
    });
    // The Runtime downloads the code zip from S3 using its role, so the role needs read access to it.
    artifact.grantRead(runtimeRole);

    // Lets the Runtime write Clippy's logs to CloudWatch under /aws/bedrock-agentcore/runtimes/.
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
    // Lets OpenTelemetry send traces to X-Ray and metrics to CloudWatch: AgentCore Observability and Evaluations
    // read these traces. These X-Ray actions do not support resource-level permissions.
    runtimeRole.addToPolicy(new iam.PolicyStatement({
      actions: ["xray:PutTraceSegments", "xray:PutTelemetryRecords", "xray:GetSamplingRules", "xray:GetSamplingTargets"],
      resources: ["*"],
    }));
    runtimeRole.addToPolicy(new iam.PolicyStatement({
      actions: ["cloudwatch:PutMetricData"],
      resources: ["*"],
      conditions: { StringEquals: { "cloudwatch:namespace": "bedrock-agentcore" } },
    }));

    // The AgentCore Runtime runs the agent code from S3 on Node.js 22.
    // - Entry point: `opentelemetry-instrument` (AWS Distro for OpenTelemetry, ADOT) starts `server.js` and records
    //   traces of every invocation, model call and tool call.
    // - PUBLIC network mode: the agent can reach the internet and AWS APIs without a VPC.
    // - HTTP protocol: the agent runs a web server on port 8080; AgentCore checks GET /ping and sends calls to POST /invocations.
    // - Lifecycle: a session stops after 5 idle minutes and lives at most 30 minutes.
    // - Environment variables: configuration that the agent code reads at startup.
    const runtime = new agentcore.CfnRuntime(this, "Runtime", {
      agentRuntimeName: agentName,
      agentRuntimeArtifact: {
        codeConfiguration: {
          code: { s3: { bucket: artifact.s3BucketName, prefix: artifact.s3ObjectKey } },
          runtime: "NODE_22",
          entryPoint: ["opentelemetry-instrument", "server.js"],
        },
      },
      networkConfiguration: { networkMode: "PUBLIC" },
      roleArn: runtimeRole.roleArn,
      protocolConfiguration: "HTTP",
      lifecycleConfiguration: { idleRuntimeSessionTimeout: 300, maxLifetime: 1800 },
      environmentVariables: {
        TRAINING_REGION: this.region,
        BEDROCK_MODEL_ID: props.bedrockModelId,
        GATEWAY_URL: gateway.attrGatewayUrl,
        MEMORY_ID: memory.attrMemoryId,
        // Clippy's tickets are stored under this name in the shared taskboard.
        STACK_NAME: props.stackName,
      },
    });
    // Create the role and its policies first: AgentCore checks the role's permissions when it creates the Runtime.
    // Wait for the target too, so Clippy never starts with a Gateway that offers no tools.
    runtime.node.addDependency(runtimeRole, target);

    // Callers never invoke a Runtime directly, but through a named endpoint: the "qualifier" in the invocation URL.
    // A named endpoint stays on the Runtime version it was created with, so it does not pick up a changed Runtime
    // (for example a new environment variable) by itself. Always keep agentRuntimeVersion set to the Runtime's
    // current version, so every deploy activates the newest version. (Only the DEFAULT endpoint follows it automatically.)
    const endpoint = new agentcore.CfnRuntimeEndpoint(this, "RuntimeEndpoint", {
      agentRuntimeId: runtime.attrAgentRuntimeId,
      agentRuntimeVersion: runtime.attrAgentRuntimeVersion,
      name: runtimeEndpointName,
    });

    // AgentCore writes each endpoint's logs to /aws/bedrock-agentcore/runtimes/<runtimeId>-<endpointName>, and creates
    // these log groups itself as soon as the Runtime starts. Left alone, they never expire and survive `npm run destroy`.
    // LogRetention gives them a retention period, whether AgentCore already created them or not, and deletes them
    // together with the stack. DEFAULT is the endpoint AgentCore always creates for a Runtime, next to our own endpoint.
    for (const [id, endpointName] of [["TrainingLogGroup", endpoint.name], ["DefaultLogGroup", "DEFAULT"]] as const) {
      new logs.LogRetention(this, id, {
        logGroupName: `/aws/bedrock-agentcore/runtimes/${runtime.attrAgentRuntimeId}-${endpointName}`,
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      });
    }

    // Outputs are values that CloudFormation shows after deployment. `npm run deploy` writes them to cdk-outputs.json.
    // Required: `npm run invoke` reads RuntimeArn and Region from that file to find the agent.
    new CfnOutput(this, "RuntimeArn", { value: runtime.attrAgentRuntimeArn });
    new CfnOutput(this, "Region", { value: this.region });
    // Informational only: nothing reads the outputs below, but they help when inspecting or calling the agent yourself.
    new CfnOutput(this, "BedrockModelId", { value: props.bedrockModelId });
    new CfnOutput(this, "GatewayUrl", { value: gateway.attrGatewayUrl });
    new CfnOutput(this, "MemoryId", { value: memory.attrMemoryId });
    // The ARN is only known after deployment, so CloudFormation must URL-encode it.
    const encodedRuntimeArn = Fn.join("%2F", Fn.split("/", Fn.join("%3A", Fn.split(":", runtime.attrAgentRuntimeArn))));
    new CfnOutput(this, "InvocationUrl", {
      value: `https://bedrock-agentcore.${this.region}.${this.urlSuffix}/runtimes/${encodedRuntimeArn}/invocations?qualifier=${endpoint.name}`,
      description: "Use npm run invoke: this endpoint requires AWS SigV4 authentication, not a browser GET.",
    });
    // An example IAM policy that gives another user or role permission to call this agent.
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
