# Assignment 2: AgentCore Gateway

Clippy Ultra runs on AWS, but he has no hands yet: he cannot reach our existing systems.
Connect him to the taskboard, so he can solve tickets.

This branch already contains the solution of assignment 1.

## Task 1: Let Clippy solve ticket 1

```shell
npm run deploy -- --profile luminis-sandbox
npm run invoke -- "Los ticket nummer 1 op" groep-1 --profile luminis-sandbox
```

Clippy cannot find the taskboard yet. Find out why and fix it in the `infra` folder.

Deploy after your fix. Until then, Clippy still runs the code of assignment 1: a reply like
"ik kan aan het werk, welk ticket?" means that your latest code is not deployed yet.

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

## Done? Go to the next assignment

Run `git stash` before you switch branches. The next branch already contains the solution of this
assignment, so your changes are not carried over, and without stashing `git checkout` can fail with
conflicts. Then:

```shell
git stash
git checkout assignment-3
```
