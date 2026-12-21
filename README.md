# Clippy Ultra: AgentCore training (TypeScript)

You are on branch **`assignment-1`**. Your assignment is in **[ASSIGNMENT.md](ASSIGNMENT.md)**.
This README explains how to set up, deploy, talk to Clippy and clean up.

**What is real?** Strands, Amazon Bedrock and AgentCore Runtime.

## 1. Before you start

Install **Node.js 22.18+**, **Git** and the **AWS CLI**. You do not need Docker, Python,
a global CDK installation or a model API key.

Ask your instructor for:
- Your sandbox AWS profile and approval to use **eu-west-1 (Ireland)**.
- Confirmation that the sandbox is **CDK bootstrapped** and has access to Nova Pro on Bedrock.

Log in (replace the example profile with the value from your instructor). If your SSO
profile is not configured yet, first run `aws configure sso --profile luminis-sandbox`.

```powershell
$env:AWS_PROFILE = "luminis-sandbox"
$env:AWS_REGION = "eu-west-1"
aws sso login --profile $env:AWS_PROFILE
aws sts get-caller-identity
```

## 2. Deploy

**Choose your deployment name first.** In [cdk.json](cdk.json), replace
`"stackName": "set-your-project-name"` with a name unique in the sandbox, for example
`"stackName": "mathieu-20261209"`. Use 3-30 lowercase letters, digits or hyphens,
starting with a letter. Keep this name for the whole training.

```powershell
npm ci
npm run deploy
```

Confirm the IAM changes. This creates the stack `<stackName>-agent` and saves its
outputs in `cdk-outputs.json`. All resources are tagged `Project=AgentCoreTraining`
and `StackName=<stackName>`.

The deployment Region is set in [cdk.json](cdk.json) (`eu-west-1`); `AWS_REGION` does
not change it.

## 3. Talk to Clippy

```powershell
npm run invoke -- "Hallo Clippy Ultra"
npm run invoke -- "Hallo Clippy Ultra" --profile profile-name
```

The endpoint is an IAM-authenticated AWS API, not a website. The command signs the
request for you. Keep the extra `--`: npm needs it to forward arguments.

## Useful commands

| Command | What it does |
| --- | --- |
| `npm run invoke -- --help` | Show usage; no AWS call |
| `npm test` | Run local tests; no AWS call |
| `npm run synth` | Generate the CloudFormation template without deploying |
| `npm run deploy` | Build and deploy your agent stack |
| `npm run destroy` | Delete your agent stack |

Every command builds the code first. Use `-- --profile profile-name` to select an AWS
profile, for example `npm run deploy -- --profile profile-name`.

## Where to find the code

| File | Read this when you want to... |
| --- | --- |
| [ASSIGNMENT.md](ASSIGNMENT.md) | Read your assignment and hints |
| [cdk.json](cdk.json) | Change the deployment name or model |
| [src/cdk/stacks.ts](src/cdk/stacks.ts) | See which AWS resources are deployed |
| [src/runtime/agent.ts](src/runtime/agent.ts) | Read Clippy's instructions |
| [src/runtime/server.ts](src/runtime/server.ts) | See the Runtime `/ping` and `/invocations` endpoints |
| [src/invoke.ts](src/invoke.ts) | See how the command line calls the Runtime |

## Switching to the next assignment

Each assignment has its own branch that already contains the solution of the previous
assignment. Your own changes are not carried over. Keep the same `stackName`:

```powershell
git stash            # or: git checkout -- .  to discard your changes
git checkout assignment-2
```

Then set your `stackName` in [cdk.json](cdk.json) again and run `npm ci` and `npm run deploy`.
This updates your existing stack.

## Using an AI assistant

[AGENTS.md](AGENTS.md) tells assistants such as GitHub Copilot to help with at most one
`TODO` at a time and to give hints before solutions. That way you still learn something.

## Common problems

| Problem | What to check |
| --- | --- |
| `Set your project name` | Set `stackName` in [cdk.json](cdk.json) |
| No deployment found | Run `npm run deploy` from this project folder |
| AWS credentials expired | Run `aws sso login --profile $env:AWS_PROFILE` again |
| Deployment denied | Ask the instructor about bootstrap and deployment permissions |
| Clippy does not answer | That is the assignment: see [ASSIGNMENT.md](ASSIGNMENT.md) |

## Costs and cleanup

This uses billable Runtime, S3, CloudWatch and Bedrock tokens. When the training is over:

```powershell
npm run destroy
```

Use the same `stackName`, account and Region as for deployment. Do **not** delete shared
CDK bootstrap resources.
