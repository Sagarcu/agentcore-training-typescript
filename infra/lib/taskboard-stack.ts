import { join } from "node:path";
import {
  Stack, CfnOutput, Duration, RemovalPolicy,
  aws_dynamodb as dynamodb,
  aws_lambda as lambda,
  aws_logs as logs,
  type StackProps,
} from "aws-cdk-lib";
import type { Construct } from "constructs";

// The instructor deploys this shared taskboard once per sandbox. Agent stacks import its Lambda ARN.
export const taskboardStackName = "agentcore-training-taskboard";
export const taskboardFunctionExport = `${taskboardStackName}-function-arn`;

export class TaskboardStack extends Stack {
  readonly taskboardFunction: lambda.Function;

  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);
    const board = new dynamodb.Table(this, "Taskboard", {
      partitionKey: { name: "actorId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const logGroup = new logs.LogGroup(this, "TaskboardLogs", {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    this.taskboardFunction = new lambda.Function(this, "TaskboardFunction", {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      handler: "index.handler",
      code: lambda.Code.fromAsset(join(process.cwd(), "build", "taskboard")),
      timeout: Duration.seconds(30),
      environment: { TASKBOARD_TABLE: board.tableName },
      logGroup,
    });
    board.grantReadWriteData(this.taskboardFunction);
    new CfnOutput(this, "TaskboardFunctionArn", {
      value: this.taskboardFunction.functionArn,
      exportName: taskboardFunctionExport,
    });
  }
}