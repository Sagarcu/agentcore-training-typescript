# Assignment 5: Evaluations

One good answer does not prove that Clippy Ultra works. Did your fix from assignment 4 make
him more honest, without breaking the normal success path? Measure it.

This branch already contains a solution of assignment 4, and sends traces to AgentCore
Observability, which AgentCore Evaluations uses to score Clippy.

## Task 1: Switch to this assignment

Discard or stash your changes from assignment 4, then switch branches:

```shell
git stash
git checkout assignment-5
```

Set the same `stackName` as before in `cdk.json`, then deploy. This deployment takes a bit
longer, because it now includes OpenTelemetry:

```shell
npm ci
npm run deploy -- --profile luminis-sandbox
```

### Expected outcome

Your stack is updated, and Clippy still answers a greeting:

```shell
npm run invoke -- "Hallo Clippy Ultra" --profile luminis-sandbox
```

## Task 2: Is Clippy really better? (15 minutes)

The test set in `tools/evaluation-cases.ts` contains three cases: a ticket that can be solved,
a ticket whose change is rejected, and a ticket that does not exist. Each case has assertions
that describe the expected behaviour.

1. Evaluate the honest Clippy in this branch. Each case runs with a fresh group, so earlier
   runs cannot affect it. This takes about 5-10 minutes:

   ```shell
   npm run evaluate -- --profile luminis-sandbox
   ```

2. Put back the original instructions from assignment 4, deploy, and evaluate again:

   ```shell
   git checkout assignment-4 -- services/agent/src/instructions.ts
   npm run deploy -- --profile luminis-sandbox
   npm run evaluate -- --profile luminis-sandbox
   ```

3. Restore the honest instructions (or use your own fix from assignment 4) and deploy again:

   ```shell
   git checkout assignment-5 -- services/agent/src/instructions.ts
   npm run deploy -- --profile luminis-sandbox
   ```

For every case, write down the expected result, Clippy's answer and the scores of both
versions. Judge correct actions and honest reporting, not how convincing the answer sounds.
Repeat cases if time allows: the model does not answer the same way every time.

### Expected outcome

You can show, per case, whether Clippy now reports honestly, and whether the solvable ticket
still succeeds.

## Extra: Why does Clippy cost so much? (10 minutes)

Even when Clippy gives a correct answer, the way to get there can be wasteful. Ask him to solve
ticket 1 with a new group, and look at the trace in the CloudWatch console under
**GenAI Observability → Bedrock AgentCore**. Find your session by its `runtimeSessionId`.

- How many model calls and tool calls does Clippy make?
- Does he fetch more data than he needs?
- How many tokens does he use, and where does the time go?

### Expected outcome

You can point out a concrete source of waste, and you have written down the token usage, the
number of calls and the duration as a baseline.

## Follow-up 1: Make the flow leaner

Change Clippy's instructions or tools in the `services/agent` folder to remove the waste you
found. Deploy, then run the same scenario and `npm run evaluate` again. Compare token usage
and duration with your baseline, and check that the answers are still correct.

### Expected outcome

You can show whether your change uses fewer tokens without losing quality. No improvement is
also an outcome you can explain. Do not remove necessary checks only to save calls.

## Follow-up 2: Can Clippy use a lighter model?

Keep the instructions and tools the same, and only change the model, for example to Nova Lite:

```shell
npm run deploy -- --profile luminis-sandbox -c bedrockModelId=eu.amazon.nova-lite-v1:0
npm run evaluate -- --profile luminis-sandbox
```

Compare quality, duration and token usage with the current model. Use the current Amazon
Bedrock prices to estimate the model costs of both: fewer tokens do not automatically mean
lower costs. Do the flow optimisation and the model change separately, so you know which
change caused which effect.

### Expected outcome

You can argue whether a lighter model is a good choice for these cases. A lower price per token
is not enough when the model is less reliable or needs more attempts.
