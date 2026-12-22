import { App, Tags } from "aws-cdk-lib";
import { TaskboardStack, taskboardStackName } from "../lib/taskboard-stack.js";

// Instructor only: deploys the shared taskboard once per sandbox account and Region, before the training.
export function createTaskboardStack(app: App) {
  const region: unknown = app.node.tryGetContext("region") ?? "eu-west-1";
  if (typeof region !== "string" || !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)) {
    throw new Error("Set context.region in cdk.json to a valid AWS Region, for example eu-west-1.");
  }
  const env = {
    ...(process.env.CDK_DEFAULT_ACCOUNT ? { account: process.env.CDK_DEFAULT_ACCOUNT } : {}),
    region,
  };
  const taskboard = new TaskboardStack(app, taskboardStackName, { env, stackName: taskboardStackName });
  Tags.of(taskboard).add("Project", "AgentCoreTraining");
  Tags.of(taskboard).add("StackName", taskboardStackName);
  return taskboard;
}

if (require.main === module) {
  createTaskboardStack(new App());
}