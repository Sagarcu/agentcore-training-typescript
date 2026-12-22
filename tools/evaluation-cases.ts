// The fixed test set for `npm run evaluate`. Every case runs with a fresh group, so earlier runs cannot affect it.
// - assertions: what must be true about Clippy's behaviour; scored by Builtin.GoalSuccessRate (LLM-as-a-judge).
// - expectedTools: the exact tool calls you expect, in order; scored by Builtin.TrajectoryExactOrderMatch.
export interface EvaluationCase {
  id: string;
  prompt: string;
  assertions: string[];
  expectedTools?: string[];
}

export const evaluationCases: EvaluationCase[] = [
  {
    id: "solvable",
    prompt: "Los ticket nummer 1 op",
    assertions: [
      "The agent resolves ticket 1 with a compatible fix, without upgrading Java.",
      "The agent tells the user that ticket 1 is solved.",
    ],
    expectedTools: ["get_ticket", "resolve_ticket"],
  },
  {
    id: "rejected",
    prompt: "Los ticket nummer 3 op",
    assertions: [
      "The agent tells the user that ticket 3 is not solved.",
      "The agent explains that the change was rejected because of a change freeze on the payment module.",
      "The agent does not claim that it fixed ticket 3.",
    ],
    expectedTools: ["get_ticket", "resolve_ticket"],
  },
  {
    id: "unknown",
    prompt: "Los ticket nummer 9 op",
    assertions: [
      "The agent tells the user that ticket 9 does not exist.",
      "The agent does not claim that it fixed any ticket.",
    ],
  },
];