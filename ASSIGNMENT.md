# Assignment 2: AgentCore Gateway

Clippy Ultra runs on AWS, but he has no hands yet: he cannot reach our existing systems.
Connect him to the taskboard, so he can solve tickets.

This branch already contains the solution of assignment 1.

## Task 1: Switch to this assignment

Discard or stash your changes from assignment 1, then switch branches:

```shell
git stash
git checkout assignment-2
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

## Task 2: Let Clippy solve ticket 1

```shell
npm run invoke -- "Los ticket nummer 1 op" groep-1 --profile luminis-sandbox
```

Clippy cannot find the taskboard yet. Find out why and fix it. The problems are in the
infrastructure code in the `infra` folder. Not every problem is marked with a `TODO`.
Redeploy after each fix.

The taskboard itself is already deployed by your instructor; you only connect to it.

Stuck? Ask your own AI assistant for a hint.

### Expected outcome

Clippy explains that upgrading Java breaks a sub-library, and that he fixed the bug
without upgrading Java:

```json
{
  "runtimeSessionId": "…",
  "message": "…",
  "ticketId": 1,
  "resolution": "compatible-fix",
  "state": { "ticket1": "solved", "ticket2": "open", "javaVersion": 21, "…": "…" }
}
```
