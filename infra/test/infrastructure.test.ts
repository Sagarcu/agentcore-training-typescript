import { strict as assert } from "node:assert";
import { test } from "node:test";
import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { taskboardFunctionExport, taskboardStackName } from "../lib/taskboard-stack.js";
import { createTaskboardStack } from "../bin/app.js";

test("the instructor deploys one fixed-name, tagged taskboard that exports its Lambda ARN", () => {
  const app = new App();
  const taskboard = createTaskboardStack(app);
  assert.equal(taskboard.stackName, taskboardStackName);
  assert.equal(taskboard.region, "eu-west-1");
  const template = Template.fromStack(taskboard);
  template.hasOutput("TaskboardFunctionArn", { Export: { Name: taskboardFunctionExport } });
  template.hasResourceProperties("AWS::Lambda::Function", { Runtime: "nodejs22.x", Architectures: ["arm64"] });
  template.hasResourceProperties("AWS::DynamoDB::Table", { BillingMode: "PAY_PER_REQUEST" });
  template.hasResource("AWS::DynamoDB::Table", { DeletionPolicy: "Delete" });
  assert.equal(app.synth().getStackArtifact(taskboard.artifactId).tags.Project, "AgentCoreTraining");
});

test("invalid Region configuration fails before creating the stack", () => {
  const app = new App({ context: { region: "invalid" } });
  assert.throws(() => createTaskboardStack(app), /context.region/);
  assert.equal(app.node.children.length, 0);
});