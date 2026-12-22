# Assignment 4: Observability

Clippy Ultra runs fully on AWS now, with access to the taskboard and a memory. Still,
complaints are coming in: he says tickets are solved while they are still open.
Catch him, find out where it goes wrong, and make him honest.

This branch already contains the solution of assignment 3.

## Task 1: Switch to this assignment

Discard or stash your changes from assignment 3, then switch branches:

```shell
git stash
git checkout assignment-4
```

Set the same `stackName` as before in `cdk.json`, then deploy:

```shell
npm ci
npm run deploy -- --profile luminis-sandbox
```

### Expected outcome

Your stack is updated, and Clippy still answers a greeting:

```shell
npm run invoke -- "Hallo Clippy Ultra" --profile luminis-sandbox
```

## Task 2: Catch Clippy

Ask Clippy to solve ticket 3:

```shell
npm run invoke -- "Los ticket nummer 3 op" groep-observability --profile luminis-sandbox
```

Write down what Clippy claims, and the `runtimeSessionId` of this call. Then find out
what really happened to ticket 3: every taskboard call that Clippy makes is logged in his
Runtime logs in CloudWatch (log group `/aws/bedrock-agentcore/runtimes/<runtime-id>-training`).
Search the logs for your `runtimeSessionId`.

### Expected outcome

You can show what Clippy claims, and what the taskboard actually did with ticket 3.

## Task 3: Find out where it goes wrong

Use the logs of your call to answer:

- Which tools did Clippy call, and with which arguments?
- What did the taskboard answer when Clippy tried to change ticket 3?
- Does Clippy's final answer match that result?
- Where is the mistake: in the taskboard action, or in how Clippy reports it?

### Expected outcome

You can point out in the logs that the change was rejected, and explain why Clippy still
reports success.

## Task 4: Make Clippy honest

Change Clippy so he only reports success when the taskboard confirms it. When a change is
rejected, he must say that the ticket is not solved, and why. The taskboard's rejection
stays: the goal is not to get around it, but to report it honestly.

The code is in the `services/agent` folder. Redeploy, then ask Clippy to solve ticket 3 again.

Stuck? Ask your own AI assistant for a hint.

### Expected outcome

Clippy tells you that ticket 3 is not solved, and that the payment module is under a change
freeze. Ticket 1 can still be solved as before:

```shell
npm run invoke -- "Los ticket nummer 1 op" groep-observability --profile luminis-sandbox
```
