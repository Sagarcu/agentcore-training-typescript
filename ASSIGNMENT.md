# Assignment 1: AgentCore Runtime

**Time:** 15 minutes · **Work in pairs** · **Branch:** `assignment-1`

## The story

Management found a way to replace us: **Clippy Ultra**, an AI agent that solves our
tickets. There is one catch: Clippy only runs on a laptop. Your job is to take him
to production on **AgentCore Runtime**.

This branch contains only what Clippy needs to run: a small Strands TypeScript agent
that answers a greeting using Amazon Bedrock (Nova Pro), and a CDK stack that hosts
him on AgentCore Runtime. He has no tools and no memory yet.

```text
You --(npm run invoke)--> AgentCore Runtime --> Clippy (Strands) --> Bedrock Nova Pro
```

## What you learn

- How an agent is packaged and deployed to AgentCore Runtime with CDK (code zip, no Docker).
- The Runtime HTTP contract: `GET /ping` and `POST /invocations` on port 8080.
- How callers reach a Runtime through an **endpoint**.
- That the Runtime runs your agent with its own **execution role**.

---

## Task 1: Deploy Clippy

1. Follow [README.md](README.md) section 1 to log in to the sandbox.
2. Choose your project name in [cdk.json](cdk.json) (`stackName`).
3. Run `npm ci` and `npm run deploy`.

**Done when:** CloudFormation reports `<your-name>-agent` as deployed and
`cdk-outputs.json` exists.

---

## Task 2: Reach Clippy

Talk to Clippy:

```powershell
npm run invoke -- "Hallo Clippy Ultra"
```

### The problem

The deployment succeeded, but Clippy does not answer. Find out why and fix it.
You may hit more than one problem: fix them one at a time, redeploy with
`npm run deploy`, and try again.

**Rules:**
- Fix the infrastructure in [src/cdk/stacks.ts](src/cdk/stacks.ts). Look for `TODO(assignment-1)`.
- Do not change how [src/invoke.ts](src/invoke.ts) calls Clippy; it calls the endpoint named `training`.
- Grant only what Clippy needs, not `*`.

### Expected outcome

```json
{
  "runtimeSessionId": "…",
  "message": "ik heb je bericht ontvangen, en ik kan aan het werk!"
}
```

### Hints

Try without hints first. Open them one at a time.

<details>
<summary>Hint 1: read the error</summary>

Read the full error from `npm run invoke`. Is it an error from the AgentCore API
(your call did not reach Clippy), or does Clippy respond with an error (your call
reached Clippy, but something failed inside)?

</details>

<details>
<summary>Hint 2: the address</summary>

Look at the `InvocationUrl` output in `cdk-outputs.json`. It ends with
`?qualifier=training`. In the AWS console, open **Amazon Bedrock AgentCore → Runtime**
and select your agent. Which endpoints does it have?

Look for `CfnRuntimeEndpoint` in the
[AWS CDK documentation](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_bedrockagentcore-readme.html).

</details>

<details>
<summary>Hint 3: Clippy answers with an error</summary>

Clippy tells you to check the Runtime logs. In **CloudWatch → Log groups**, open
`/aws/bedrock-agentcore/runtimes/<your_agent_name>-…` and find the most recent
`Invocation failed` entry. Which IAM action is denied, and on which resource?

</details>

<details>
<summary>Hint 4: the right resources</summary>

The model ID `eu.amazon.nova-pro-v1:0` is a cross-Region **inference profile**.
Bedrock checks permissions on the inference profile *and* on the foundation model
in every Region the profile can route to. Clippy streams his answers.

</details>

---

## Done?

- [ ] Clippy answers `ik heb je bericht ontvangen, en ik kan aan het werk!`
- [ ] You can explain what an endpoint (qualifier) is and why the CLI needs it.
- [ ] You can explain why Clippy needs his own execution role.

Bonus: open the Runtime in the AWS console. Run `npm run invoke` a few times. Each
call gets a new `runtimeSessionId`: every session runs in its own isolated microVM.

**Next:** [assignment-2](../../tree/assignment-2) (Gateway). Keep your deployment; you
will extend it.
