# Assignment 1: AgentCore Runtime

Clippy Ultra only runs on a laptop. Take him to production on AgentCore Runtime.

## Task 1: Log in to AWS

Install **Node.js 22.18+**, **Git** and the **AWS CLI** first. Then configure your AWS
profile:

```shell
aws configure sso --profile clippy-sandbox
```

When asked, enter:

- **SSO session name:** `luminis`
- **SSO start URL:** `https://luminis.awsapps.com/start`
- **SSO Region:** `eu-west-1`
- **SSO registration scopes:** press Enter to keep the default
- A browser window opens: log in and allow access.
- **Account:** `aws-amsterdam-sandbox`
- **Role:** the default role offered for that account
- **Default client Region:** `eu-west-1`
- **Default output format:** press Enter

Tell your terminal to use this profile, so you do not have to add `--profile` to every command. Do this in
every new terminal window:

```shell
# macOS, Linux, Git Bash
export AWS_PROFILE=clippy-sandbox

# Windows PowerShell
$env:AWS_PROFILE = "clippy-sandbox"

# Windows cmd
set AWS_PROFILE=clippy-sandbox
```

Already configured, or has your session expired? Log in again with:

```shell
aws sso login
```

### Expected outcome

`aws sts get-caller-identity` shows the sandbox account.

## Task 2: Deploy Clippy

Copy the settings template once, and set your own `stackName` in `cdk.json`: a unique name of 3-30
lowercase letters, digits or hyphens, for example `mathieu-20261209`. Your `cdk.json` is not in git, so
you keep it when you switch to the next assignment.

```shell
cp cdk.template.json cdk.json
```

Then deploy:

```shell
npm ci
npm run deploy
```

### Expected outcome

The stack `agentcore-training-<stackName>-agent` is deployed and `cdk-outputs.json` exists.

## Task 3: Reach Clippy

```shell
npm run invoke -- "Hallo Clippy Ultra"
```

Clippy does not answer yet. Find out why and fix it. The problems are in the
infrastructure code in the `infra` folder. Not every problem is marked with a `TODO`.
Redeploy after each fix.

Stuck? Ask your own AI assistant for a hint.

### Expected outcome

```json
{
  "runtimeSessionId": "…",
  "message": "ik heb je bericht ontvangen, en ik kan aan het werk!"
}
```

## Done? Go to the next assignment

Run `git stash` before you switch branches. The next branch already contains the solution of this
assignment, so your changes are not carried over, and without stashing `git checkout` can fail with
conflicts. Then:

```shell
git stash
git checkout assignment-2
```
