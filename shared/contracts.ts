export const greetingReply = "ik heb je bericht ontvangen, en ik kan aan het werk!";
export const runtimeEndpointName = "training";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export class InputError extends Error {}
