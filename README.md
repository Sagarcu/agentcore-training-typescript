# Clippy Ultra: shared taskboard (instructor only)

This branch contains only the shared taskboard: one Lambda function and one DynamoDB table.
All participant agents connect to it through their own AgentCore Gateway. It already contains
the tickets for every assignment:

| Ticket | Used in | Behaviour |
| --- | --- | --- |
| 1 | Assignment 2 | Solved with a compatible fix; upgrading Java is refused |
| 2 | Assignment 3 | Can be solved by upgrading Java 25, which breaks ticket 1 again |
| 3 | Assignment 4 | Every change is rejected (change freeze); the call itself succeeds |

The tools `get_ticket` and `resolve_ticket` are used from assignment 2 onwards. Assignment 5 adds
`list_tickets`, which returns the whole board including a long history per ticket: a deliberately
expensive tool for the cost exercise.

Every agent stack and group gets its own tickets, stored under `<stackName>:<group>`.

## Deploy once, before the training

Deploy in the same account and Region as the participants (`eu-west-1`, see `cdk.json`).
The account must be CDK bootstrapped. Select your AWS profile once per terminal window with the
`AWS_PROFILE` environment variable, so no command needs `--profile`.

```shell
# macOS, Linux, Git Bash
export AWS_PROFILE=clippy-sandbox

# Windows PowerShell
$env:AWS_PROFILE = "clippy-sandbox"

# Windows cmd
set AWS_PROFILE=clippy-sandbox
```

```shell
npm ci
npm run deploy
```

This creates the stack `agentcore-training-taskboard`, which exports the Lambda ARN as
`agentcore-training-taskboard-function-arn`. Participant stacks import that export, so
deploy this stack before participants deploy assignment 2. Do not redeploy it during the
training.

## Enable CloudWatch Transaction Search once (assignment 5)

Assignment 5 uses AgentCore Observability traces and AgentCore Evaluations. Both need CloudWatch
Transaction Search, once per account. In the CloudWatch console (Region `eu-west-1`), open
**Application Signals → Transaction Search**, choose **Enable Transaction Search**, select
**For X-Ray users** and keep 1% indexing (free tier). It can take about 10 minutes before spans
are available.

## Clean up after the training

Delete all participant agent stacks first: CloudFormation refuses to delete this stack while
an agent stack still imports its export. Then:

```shell
npm run destroy
```

This deletes all ticket data.