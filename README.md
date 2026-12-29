# Clippy Ultra: AgentCore training (TypeScript)

Your assignment is in `ASSIGNMENT.md`. Each assignment has its own branch.

Switching to another branch? Run `git stash` first. The next branch already contains the solution of
the previous assignment, so your own changes are not carried over, and without stashing `git checkout`
can fail with conflicts.

## Where to find the code

```text
infra/            AWS CDK: what is deployed to AWS
services/agent/   Clippy: the agent that runs inside AgentCore Runtime
```

## Working in your own AWS sandbox

During the training the instructor deploys the shared taskboard once. If you work in your own
sandbox account instead, **deploy the taskboard yourself first**, in the same account and Region
as your agent (`eu-west-1`, CDK bootstrapped). Your agent stack imports it: without it, a deploy
from assignment 2 onwards fails with `No export named agentcore-training-taskboard-function-arn`.

```shell
git stash
git checkout taskboard
npm ci
npm run deploy
git checkout assignment-1
```

Use the same AWS profile as for your agent (select it with `AWS_PROFILE`, see Task 1 of assignment 1).
Do this once and do not redeploy it while you work on the assignments. The `README.md` of the
`taskboard` branch also explains the one-time CloudWatch setup for assignment 5 and how to clean
up (delete your agent stack first, then the taskboard).

Stuck? Ask your own AI assistant. It gives hints until you can explain the problem
yourself, and then helps you write the fix.
