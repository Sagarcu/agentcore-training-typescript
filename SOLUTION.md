# Clippy Ultra: complete solution

This branch contains the complete, working Clippy Ultra: every assignment solved, including
the follow-up assignments of assignment 5. Every `assignment-N` branch starts from the solution
of the assignment before it.

| Assignment | Problem | Solution | Where |
| --- | --- | --- | --- |
| 1 Runtime | No endpoint called `training` (TODO) | `CfnRuntimeEndpoint` named `training` | `infra/lib/agent-stack.ts` |
| 1 Runtime | The Bedrock policy is not attached to the Runtime role (no TODO) | `runtimeRole.addToPolicy(bedrockPolicy)` | `infra/lib/agent-stack.ts` |
| 2 Gateway | No Gateway target for the taskboard Lambda (TODO) | `CfnGatewayTarget` named `taskboard` with `GATEWAY_IAM_ROLE` and the tool schema | `infra/lib/agent-stack.ts` |
| 2 Gateway | `resolve_ticket` schema lacks `resolution` (no TODO) | Add `resolution` to the properties and `required` | `infra/lib/taskboard-tools.ts` |
| 3 Memory | No Memory, permissions or `MEMORY_ID` (TODO) | `CfnMemory`, `CreateEvent`/`ListEvents` on its ARN, `MEMORY_ID` env var | `infra/lib/agent-stack.ts` |
| 3 Memory | The agreement is saved in the current Runtime session (no TODO) | Save it in the `working-agreements` session | `services/agent/src/memory.ts` |
| 4 Observability | Clippy always reports success | Only report success for status `solved`; explain a rejection | `services/agent/src/instructions.ts` |
| 5 Evaluations (follow-up 1) | Clippy fetches the whole board for every ticket | Only use `list_tickets` for an overview question | `services/agent/src/instructions.ts` |

Follow-up 2 of assignment 5 (a lighter model) needs no code change:
`npm run deploy -- -c bedrockModelId=eu.amazon.nova-lite-v1:0`.

The shared taskboard is deployed by the instructor from the `taskboard` branch.