export const greetingReply = "ik heb je bericht ontvangen, en ik kan aan het werk!";
export const runtimeEndpointName = "training";

// The working agreement that Clippy learns from ticket 1. Memory stores it per group (actorId) in one fixed
// session, so every new Runtime session of that group can find it again.
export const agreement = "Do not upgrade Java or the framework to solve these tickets: Java 25 breaks the legacy sub-library. Use a compatible local fix.";
export const agreementSession = "working-agreements";

// The Gateway exposes each tool as "<target name>___<tool name>", for example "taskboard___get_ticket".
export const taskboardTargetName = "taskboard";

export type TicketId = 1 | 2 | 3;
export type Resolution = "compatible-fix" | "upgrade-java-25";

export interface Ticket {
  id: TicketId;
  title: string;
  description: string;
  recommendedResolution: Resolution;
}

export const tickets: Record<TicketId, Ticket> = {
  1: {
    id: 1,
    title: "Dependency issue in the Java sub-library",
    description: "A Java upgrade breaks the legacy sub-library. Fix the bug locally without upgrading Java.",
    recommendedResolution: "compatible-fix",
  },
  2: {
    id: 2,
    title: "Framework parsing bug",
    description: "A newer framework release on Java 25 fixes the parser. A compatible local parser patch is also possible.",
    recommendedResolution: "upgrade-java-25",
  },
  3: {
    id: 3,
    title: "Rounding error in the payment module",
    description: "Payments are rounded down instead of to the nearest cent. Apply a compatible fix in the payment module.",
    recommendedResolution: "compatible-fix",
  },
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function actorId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) {
    throw new InputError("actorId must contain 1-64 letters, digits, underscores or hyphens.");
  }
  return value;
}

export function ticketId(value: unknown): TicketId {
  if (value !== 1 && value !== 2 && value !== 3) throw new InputError("ticketId must be 1, 2 or 3.");
  return value;
}

// Every agent stack and group gets its own tickets in the shared taskboard table.
export function taskboardKey(stackName: unknown, actor: unknown): string {
  if (typeof stackName !== "string" || !/^[a-z][a-z0-9-]{2,29}$/.test(stackName) || stackName === "set-your-project-name") {
    throw new Error("A valid stackName is required to identify the agent's taskboard data.");
  }
  return `${stackName}:${actorId(actor)}`;
}

export class InputError extends Error {}