import { Agent, type Model } from "@strands-agents/sdk";
import { greetingReply, InputError, isRecord } from "../../../shared/contracts.js";

const instructions = `You are Clippy Ultra, a Dutch-speaking software maintenance training agent.
For a greeting respond exactly: ${greetingReply}
Otherwise answer briefly in Dutch that you are ready to work. Return plain text, not JSON.`;

export interface AgentDependencies {
  model?: Model;
}

export function parseInput(value: unknown) {
  if (!isRecord(value)) throw new InputError("The request body must be a JSON object.");
  if (typeof value.prompt !== "string" || !value.prompt.trim() || value.prompt.length > 4000) {
    throw new InputError("prompt must contain 1-4000 characters.");
  }
  return { prompt: value.prompt };
}

export async function invokeAgent(input: unknown, dependencies: AgentDependencies) {
  const { prompt } = parseInput(input);
  if (!dependencies.model) throw new Error("The Strands Bedrock model is not configured.");

  const agent = new Agent({
    model: dependencies.model,
    systemPrompt: instructions,
    printer: false,
    retryStrategy: null,
    contextManager: false,
  });
  const result = await agent.invoke(prompt, {
    cancelSignal: AbortSignal.timeout(60_000),
    limits: { turns: 2, outputTokens: 2048, totalTokens: 8_000 },
  });
  if (result.stopReason !== "endTurn" && result.stopReason !== "stopSequence") {
    throw new Error(`Strands did not complete the invocation: ${result.stopReason}`);
  }
  const message = result.lastMessage.content
    .filter(block => block.type === "textBlock")
    .map(block => block.text)
    .join("")
    .trim();
  if (!message) throw new Error("Strands returned no text response.");
  return { message };
}
