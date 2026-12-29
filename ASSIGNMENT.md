# Assignment 3: AgentCore Memory

Clippy Ultra can solve tickets now, but he has dementia: every conversation starts from
scratch. Give him a memory, so he remembers the working agreements he learns.

This branch already contains the solution of assignment 2.

## Task 1: Let Clippy solve ticket 2

Use a new group name, so you start with fresh tickets. Solve ticket 1 first, then ticket 2:

```shell
npm run invoke -- "Los ticket nummer 1 op" groep-memory --profile luminis-sandbox
npm run invoke -- "Los ticket nummer 2 op" groep-memory --profile luminis-sandbox
```

For ticket 2, Clippy upgrades to Java 25 and breaks ticket 1 again: he forgot what he
learned from ticket 1. Find out why and fix it. The problems are in the `infra` and
`services/agent` folders. Not every problem is marked with a `TODO`.
Redeploy after each fix, then solve ticket 1 and ticket 2 again.

Stuck? Ask your own AI assistant for a hint.

### Expected outcome

Ticket 1 stores the working agreement:

```json
{ "ticketId": 1, "resolution": "compatible-fix", "agreementStored": true, "…": "…" }
```

For ticket 2, Clippy remembers it and fixes the bug without upgrading Java or the framework:

```json
{
  "ticketId": 2,
  "resolution": "compatible-fix",
  "memoryUsed": true,
  "state": { "ticket1": "solved", "ticket2": "solved", "javaVersion": 21, "…": "…" },
  "…": "…"
}
```

## Done? Go to the next assignment

Run `git stash` before you switch branches. The next branch already contains the solution of this
assignment, so your changes are not carried over, and without stashing `git checkout` can fail with
conflicts. Then:

```shell
git stash
git checkout assignment-4
```
