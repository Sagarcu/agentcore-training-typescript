# AgentCore training: Clippy Ultra (TypeScript)

Management found a way to replace us: Clippy Ultra, an AI agent that solves our tickets. In this
training you take him from a laptop to production on AWS Bedrock AgentCore, step by step.

Clippy is built with Strands Agents for TypeScript and deployed with the AWS CDK.

## Assignments

Every assignment has its own branch. Each branch already contains the solution of the assignment
before it, so you can always continue, even if you did not finish the previous one.

| Branch | Topic | What you do |
| --- | --- | --- |
| `assignment-1` | AgentCore Runtime | Deploy Clippy and make him reachable |
| `assignment-2` | AgentCore Gateway | Connect Clippy to the taskboard |
| `assignment-3` | AgentCore Memory | Make Clippy remember a working agreement |
| `assignment-4` | Observability | Catch Clippy reporting false success, and make him honest |
| `assignment-5` | Evaluations | Prove that Clippy is better, and make him cheaper |

Start with:

```shell
git clone https://github.com/Sagarcu/agentcore-training-typescript.git
cd agentcore-training-typescript
git checkout assignment-1
```

Then open `ASSIGNMENT.md` in that branch.

## Before the training

- Node.js 22.18 or newer, Git and the AWS CLI.
- Access to the AWS sandbox account; `ASSIGNMENT.md` of assignment 1 explains how to log in.
- Optional: an AI assistant such as GitHub Copilot. The assignments contain no hints; `AGENTS.md`
  in every branch turns your assistant into a coach.

Clone the repository outside a OneDrive-synced folder: `npm ci` can fail on files that OneDrive
is syncing.

## Instructors

| Branch | Contents |
| --- | --- |
| `taskboard` | The shared taskboard (Lambda and DynamoDB). Deploy it once, before the training. |
| `solution` | The complete solution, with an overview of every problem in `SOLUTION.md`. |