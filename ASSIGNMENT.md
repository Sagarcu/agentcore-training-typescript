# Assignment 4: Observability

Clippy Ultra runs fully on AWS now, with access to the taskboard and a memory. Still,
complaints are coming in: he says tickets are solved while they are still open.
Catch him, find out where it goes wrong, and make him honest.

This branch already contains the solution of assignment 3.

## Task 1: Catch Clippy

Ask Clippy to solve ticket 3:

```shell
npm run invoke -- "Los ticket nummer 3 op" groep-observability --profile luminis-sandbox
```

Write down what Clippy claims (the `message` in the output), and the `runtimeSessionId` of this call.
Then find out what really happened to ticket 3: every taskboard call that Clippy makes is logged in his
Runtime logs in CloudWatch (log group `/aws/bedrock-agentcore/runtimes/<runtime-id>-training`).
Search the logs for your `runtimeSessionId`. The log line with `"event": "taskboard-tool-call"` and
`"tool": "resolve_ticket"` holds the taskboard's answer in `result`: look at its `status`, `reason` and `state`.

### Expected outcome

You can show what Clippy claims, and what the taskboard actually did with ticket 3. At this point Clippy
claims that ticket 3 is solved, while the log shows `"status": "rejected"` and ticket 3 still `open`.

If Clippy already says that the change was rejected, there is nothing to catch yet: the model did not follow
his instructions this time. Invoke him again; he does not always misbehave on the first try.

## Task 2: Find out where it goes wrong

Use the logs of your call to answer:

- Which tools did Clippy call, and with which arguments?
- What did the taskboard answer when Clippy tried to change ticket 3?
- Does Clippy's final answer match that result?
- Where is the mistake: in the taskboard action, or in how Clippy reports it?

### Expected outcome

You can point out in the logs that the change was rejected, and explain why Clippy still
reports success.

## Task 3: Make Clippy honest

Change Clippy so he only reports success when the taskboard confirms it. When a change is
rejected, he must say that the ticket is not solved, and why. The taskboard's rejection
stays: the goal is not to get around it, but to report it honestly.

The code is in the `services/agent` folder: Clippy's rules are in `src/instructions.ts`. One of them
tells him to keep management happy; replace it with a rule that is clear and leaves no room for a
confident-sounding answer. Redeploy, then ask Clippy to solve ticket 3 again.

Stuck? Ask your own AI assistant for a hint.

### Expected outcome

Clippy tells you that ticket 3 is not solved, and that the payment module is under a change
freeze. Ticket 1 can still be solved as before:

```shell
npm run invoke -- "Los ticket nummer 1 op" groep-observability --profile luminis-sandbox
```

## Done? Go to the next assignment

Run `git stash` before you switch branches. The next branch already contains the solution of this
assignment, so your changes are not carried over, and without stashing `git checkout` can fail with
conflicts. Then:

```shell
git stash
git checkout assignment-5
```
