import { App, Fn, Tags } from "aws-cdk-lib";
import { ClippyStack } from "../lib/agent-stack.js";
import { TaskboardStack, taskboardFunctionExport, taskboardStackName } from "../lib/taskboard-stack.js";

export function createTrainingStacks(app: App) {
  const region: unknown = app.node.tryGetContext("region") ?? "eu-west-1";
  if (typeof region !== "string" || !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)) {
    throw new Error("Set context.region in cdk.json to a valid AWS Region, for example eu-west-1.");
  }
  const env = {
    ...(process.env.CDK_DEFAULT_ACCOUNT ? { account: process.env.CDK_DEFAULT_ACCOUNT } : {}),
    region,
  };

  // Instructor only: `npm run deploy:taskboard` deploys the shared taskboard once per sandbox.
  const deployment: unknown = app.node.tryGetContext("deployment") ?? "agent";
  if (deployment === "taskboard") {
    const taskboard = new TaskboardStack(app, taskboardStackName, { env, stackName: taskboardStackName });
    Tags.of(taskboard).add("Project", "AgentCoreTraining");
    Tags.of(taskboard).add("StackName", taskboardStackName);
    return { taskboard };
  }
  if (deployment !== "agent") throw new Error("deployment must be agent or taskboard.");

  const name: unknown = app.node.tryGetContext("stackName");
  if (typeof name !== "string" || name.length === 0 || name === "set-your-project-name") {
    throw new Error('Set your project name before deploying: replace context.stackName in cdk.json with your own unique name, or pass -c stackName=<your-project-name>. The placeholder "set-your-project-name" cannot be deployed.');
  }
  if (!/^[a-z][a-z0-9-]{2,29}$/.test(name)) {
    throw new Error("Set context.stackName in cdk.json to your project name: use 3-30 lowercase letters, digits or hyphens, starting with a letter.");
  }
  const modelId: unknown = app.node.tryGetContext("bedrockModelId");
  if (typeof modelId !== "string") throw new Error("bedrockModelId must be a Bedrock model or system inference profile ID.");

  const agent = new ClippyStack(app, `agentcore-training-${name}-agent`, {
    env, stackName: name, bedrockModelId: modelId,
    // Reads the ARN that the instructor's taskboard stack exports; this never changes the shared stack.
    taskboardFunctionArn: Fn.importValue(taskboardFunctionExport),
  });
  Tags.of(app).add("Project", "AgentCoreTraining");
  Tags.of(app).add("StackName", name);
  return { agent };
}

if (require.main === module) {
  createTrainingStacks(new App());
}