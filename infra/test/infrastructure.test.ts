import { strict as assert } from "node:assert";
import { test } from "node:test";
import { App, Fn, Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { ClippyStack } from "../lib/agent-stack.js";
import { createTrainingStacks, taskboardFunctionExport } from "../bin/app.js";

const modelId = "eu.amazon.nova-pro-v1:0";
const taskboardFunctionArn = Fn.importValue(taskboardFunctionExport);

function agentStack(app: App): ClippyStack {
  return createTrainingStacks(app);
}

test("deployment defaults to eu-west-1 even when the shell selects another Region", () => {
  const previousRegion = process.env.CDK_DEFAULT_REGION;
  process.env.CDK_DEFAULT_REGION = "us-east-1";
  try {
    const app = new App({ context: { stackName: "region-test", bedrockModelId: modelId } });
    const agent = agentStack(app);
    assert.equal(agent.region, "eu-west-1");
    assert.equal(app.synth().getStackArtifact(agent.artifactId).environment.region, "eu-west-1");
    Template.fromStack(agent).hasOutput("Region", { Value: "eu-west-1" });
  } finally {
    if (previousRegion === undefined) delete process.env.CDK_DEFAULT_REGION;
    else process.env.CDK_DEFAULT_REGION = previousRegion;
  }
});

test("an explicit CDK Region override is applied", () => {
  const app = new App({ context: { region: "eu-central-1", stackName: "region-test", bedrockModelId: modelId } });
  assert.equal(agentStack(app).region, "eu-central-1");
});

test("invalid Region configuration fails before creating stacks", () => {
  const app = new App({ context: { region: "invalid", stackName: "region-test", bedrockModelId: modelId } });
  assert.throws(() => createTrainingStacks(app), /context.region.*eu-west-1/);
  assert.equal(app.node.children.length, 0);
});

test("a deployment name is required before any stacks are created", () => {
  for (const name of [undefined, "", null, 123, "set-your-project-name"]) {
    const app = new App({ context: { stackName: name } });
    assert.throws(() => createTrainingStacks(app), /Set your project name.*context.stackName in cdk.json/);
    assert.equal(app.node.children.length, 0);
  }
});

test("invalid deployment names fail instead of being silently changed", () => {
  for (const name of ["ab", "Mathieu", "my name", "my_name", "-mathieu", "a".repeat(31)]) {
    const app = new App({ context: { stackName: name } });
    assert.throws(() => createTrainingStacks(app), /context.stackName.*3-30/);
    assert.equal(app.node.children.length, 0);
  }
});

test("participant deployment creates one tagged agent stack", () => {
  const name = "mathieu-20261107";
  const app = new App({ context: { stackName: name, bedrockModelId: modelId } });
  const agent = agentStack(app);
  assert.equal(app.node.children.filter(child => child instanceof Stack).length, 1);
  assert.equal(agent.stackName, `agentcore-training-${name}-agent`);
  const artifact = app.synth().getStackArtifact(agent.artifactId);
  assert.equal(artifact.tags.StackName, name);
  assert.equal(artifact.tags.Project, "AgentCoreTraining");
  assert.match(String(Template.fromStack(agent).toJSON().Description), /AgentCore Training/);
});

test("deploys a Node.js code-zip Runtime with logging permissions", () => {
  const app = new App();
  const agent = new ClippyStack(app, "test-agent", {
    env: { account: "123456789012", region: "eu-west-1" }, stackName: "test-clippy", bedrockModelId: modelId, taskboardFunctionArn,
  });
  const template = Template.fromStack(agent);
  template.resourceCountIs("AWS::BedrockAgentCore::Runtime", 1);
  template.hasResourceProperties("AWS::BedrockAgentCore::Runtime", {
    AgentRuntimeName: "test_clippy",
    AgentRuntimeArtifact: { CodeConfiguration: {
      Runtime: "NODE_22", EntryPoint: ["opentelemetry-instrument", "server.js"], Code: { S3: Match.objectLike({ Bucket: Match.anyValue(), Prefix: Match.anyValue() }) },
    } },
    NetworkConfiguration: { NetworkMode: "PUBLIC" },
    ProtocolConfiguration: "HTTP",
    EnvironmentVariables: { TRAINING_REGION: "eu-west-1", BEDROCK_MODEL_ID: modelId, GATEWAY_URL: Match.anyValue(), MEMORY_ID: Match.anyValue(), STACK_NAME: "test-clippy" },
  });
  template.hasResourceProperties("AWS::IAM::Policy", {
    PolicyDocument: { Statement: Match.arrayWith([
      Match.objectLike({
        Action: ["logs:CreateLogStream", "logs:PutLogEvents"],
        Resource: { "Fn::Join": ["", ["arn:", { Ref: "AWS::Partition" }, ":logs:eu-west-1:123456789012:log-group:/aws/bedrock-agentcore/runtimes/*:log-stream:*"]] },
      }),
    ]) },
  });
  template.hasResourceProperties("AWS::BedrockAgentCore::RuntimeEndpoint", { Name: "training", AgentRuntimeVersion: Match.anyValue() });
  template.hasResourceProperties("AWS::IAM::Policy", {
    PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({
      Action: ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
      Resource: [
        "arn:aws:bedrock:eu-west-1:123456789012:inference-profile/eu.amazon.nova-pro-v1:0",
        "arn:aws:bedrock:*::foundation-model/amazon.nova-pro-v1:0",
      ],
    })]) },
  });
  template.hasOutput("RuntimeArn", { Value: Match.anyValue() });
  for (const endpointName of ["training", "DEFAULT"]) {
    // LogRetention (not a LogGroup) because AgentCore creates these groups itself, which would make a LogGroup fail with AlreadyExists.
    template.hasResource("Custom::LogRetention", {
      Properties: {
        LogGroupName: { "Fn::Join": ["", ["/aws/bedrock-agentcore/runtimes/", { "Fn::GetAtt": [Match.anyValue(), "AgentRuntimeId"] }, `-${endpointName}`]] },
        RetentionInDays: 7,
        RemovalPolicy: "destroy",
      },
    });
  }
  template.hasOutput("BedrockModelId", { Value: modelId });
  assert.ok(JSON.stringify(template.toJSON().Outputs.InvocationUrl.Value).includes("%2F"));
  app.synth();
});

test("model ARNs are rejected", () => {
  const app = new App();
  assert.throws(() => new ClippyStack(app, "test-agent", {
    stackName: "test-clippy", bedrockModelId: "arn:aws:bedrock:eu-west-1::foundation-model/amazon.nova-pro-v1:0", taskboardFunctionArn,
  }), /not an ARN/);
});

test("an IAM-authenticated Gateway may invoke the shared taskboard Lambda and Clippy may call the Gateway", () => {
  const app = new App();
  const template = Template.fromStack(new ClippyStack(app, "test-agent", {
    env: { account: "123456789012", region: "eu-west-1" }, stackName: "test-clippy", bedrockModelId: modelId, taskboardFunctionArn,
  }));
  template.hasResourceProperties("AWS::BedrockAgentCore::Gateway", { Name: "test-clippy-gateway", AuthorizerType: "AWS_IAM", ProtocolType: "MCP" });
  template.hasResourceProperties("AWS::IAM::Policy", {
    PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({
      Action: "lambda:InvokeFunction", Resource: { "Fn::ImportValue": taskboardFunctionExport },
    })]) },
  });
  template.hasResourceProperties("AWS::IAM::Policy", {
    PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({
      Action: "bedrock-agentcore:InvokeGateway", Resource: { "Fn::GetAtt": [Match.anyValue(), "GatewayArn"] },
    })]) },
  });
  template.hasOutput("GatewayUrl", { Value: Match.anyValue() });
  template.hasResourceProperties("AWS::BedrockAgentCore::GatewayTarget", {
    Name: "taskboard",
    CredentialProviderConfigurations: [{ CredentialProviderType: "GATEWAY_IAM_ROLE" }],
    TargetConfiguration: { Mcp: { Lambda: {
      LambdaArn: { "Fn::ImportValue": taskboardFunctionExport },
      ToolSchema: { InlinePayload: Match.arrayWith([
        Match.objectLike({ Name: "list_tickets" }),
        Match.objectLike({ Name: "get_ticket" }),
        Match.objectLike({ Name: "resolve_ticket", InputSchema: Match.objectLike({
          Properties: Match.objectLike({ resolution: Match.anyValue() }),
          Required: Match.arrayWith(["resolution"]),
        }) }),
      ]) },
    } } },
  });
  template.hasResource("AWS::BedrockAgentCore::Runtime", { DependsOn: Match.arrayWith(["TaskboardTarget"]) });
  // The only Lambda is CDK's LogRetention helper; the taskboard Lambda is never created here.
  template.resourceCountIs("AWS::Lambda::Function", 1);
  template.resourcePropertiesCountIs("AWS::Lambda::Function", { Environment: { Variables: { TASKBOARD_TABLE: Match.anyValue() } } }, 0);
  template.resourceCountIs("AWS::DynamoDB::Table", 0);
});

test("participant agent stacks import the shared taskboard instead of creating it", () => {
  const template = Template.fromStack(agentStack(new App({ context: { stackName: "groep-1", bedrockModelId: modelId } })));
  template.hasResourceProperties("AWS::IAM::Policy", {
    PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({ Resource: { "Fn::ImportValue": taskboardFunctionExport } })]) },
  });
});

test("Clippy gets a Memory with 30-day events and may only save and read its own events", () => {
  const template = Template.fromStack(new ClippyStack(new App(), "test-agent", {
    env: { account: "123456789012", region: "eu-west-1" }, stackName: "test-clippy", bedrockModelId: modelId, taskboardFunctionArn,
  }));
  template.hasResourceProperties("AWS::BedrockAgentCore::Memory", { Name: "test_clippy_memory", EventExpiryDuration: 30 });
  template.hasResourceProperties("AWS::IAM::Policy", {
    PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({
      Action: ["bedrock-agentcore:CreateEvent", "bedrock-agentcore:ListEvents"],
      Resource: { "Fn::GetAtt": [Match.anyValue(), "MemoryArn"] },
    })]) },
  });
  template.hasOutput("MemoryId", { Value: Match.anyValue() });
});
test("Clippy may send OpenTelemetry traces to X-Ray and metrics to the bedrock-agentcore namespace", () => {
  const template = Template.fromStack(new ClippyStack(new App(), "test-agent", {
    env: { account: "123456789012", region: "eu-west-1" }, stackName: "test-clippy", bedrockModelId: modelId, taskboardFunctionArn,
  }));
  template.hasResourceProperties("AWS::IAM::Policy", {
    PolicyDocument: { Statement: Match.arrayWith([
      Match.objectLike({ Action: Match.arrayWith(["xray:PutTraceSegments", "xray:PutTelemetryRecords"]), Resource: "*" }),
      Match.objectLike({ Action: "cloudwatch:PutMetricData", Condition: { StringEquals: { "cloudwatch:namespace": "bedrock-agentcore" } } }),
    ]) },
  });
});