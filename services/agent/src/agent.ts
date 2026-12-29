import { randomUUID } from "node:crypto";
import { Agent, tool, type Model } from "@strands-agents/sdk";
import { z } from "zod";
import {
  actorId, agreement, InputError, isRecord, taskboardKey, taskboardTargetName, ticketId,
  type Resolution, type TicketId,
} from "../../../shared/contracts.js";
import { instructions } from "./instructions.js";

export interface AgentDependencies {
  stackName: string;
  model?: Model;
  gateway?: { call(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> };
  memory?: {
    recallsAgreement(actor: string, signal?: AbortSignal): Promise<boolean>;
    rememberAgreement(actor: string, signal?: AbortSignal): Promise<void>;
  };
}

interface ResolvedTicket {
  ticketId: TicketId;
  resolution: Resolution;
  state: Record<string, unknown>;
}

export function parseInput(value: unknown) {
  if (!isRecord(value)) throw new InputError("The request body must be a JSON object.");
  const actor = actorId(value.actorId);
  if (typeof value.prompt !== "string" || !value.prompt.trim() || value.prompt.length > 4000) {
    throw new InputError("prompt must contain 1-4000 characters.");
  }

  let id: TicketId | undefined;
  const match = /\b(?:ticket|issue)\s*(?:nummer\s*|number\s*|#\s*)?(\d+)\b/i.exec(value.prompt);
  if (value.ticketId !== undefined) {
    id = ticketId(value.ticketId);
  } else if (match && [1, 2, 3].includes(Number(match[1]))) {
    id = ticketId(Number(match[1]));
  }
  // An unknown ticket number in the prompt is left to Clippy: he should explain that it does not exist.
  return { actor, id, prompt: value.prompt };
}

// The taskboard result is checked in code, so Clippy cannot report success that did not happen.
function verifyResolution(result: Record<string, unknown>, id: TicketId, resolution: Resolution): ResolvedTicket {
  if (result.ticketId !== id || result.resolution !== resolution || !isRecord(result.state)) {
    throw new Error("Taskboard did not confirm the requested resolution.");
  }
  const state = result.state;
  const ticketIsSolved = state[`ticket${id}`] === "solved";
  const javaVersionIsCorrect = state.javaVersion === (resolution === "upgrade-java-25" ? 25 : 21);
  const regressionIsRecorded = resolution !== "upgrade-java-25" || state.ticket1 === "regressed";
  if (!ticketIsSolved || !javaVersionIsCorrect || !regressionIsRecorded) {
    throw new Error("Taskboard did not confirm the requested resolution.");
  }
  return { ticketId: id, resolution, state };
}

// runtimeSessionId identifies the current conversation; AgentCore Runtime starts a new one for every `npm run invoke`.
export async function invokeAgent(input: unknown, dependencies: AgentDependencies, runtimeSessionId: string = randomUUID()) {
  const { actor, id: requestedTicketId, prompt } = parseInput(input);
  if (!dependencies.model) throw new Error("The Strands Bedrock model is not configured.");
  taskboardKey(dependencies.stackName, actor);

  const signal = AbortSignal.timeout(180_000);
  // Without Memory, Clippy starts every conversation without knowing any working agreement.
  const hasAgreement = dependencies.memory ? await dependencies.memory.recallsAgreement(actor, signal) : false;
  let readTicketId: TicketId | undefined;
  let resolvedTicket: ResolvedTicket | undefined;
  let rejectedTicketId: TicketId | undefined;
  let agreementStored = false;
  let toolError: Error | undefined;

  // Strands shows tool errors to the model; also retain them so a failed AWS call cannot become a success response.
  async function runTool<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      toolError ??= error instanceof Error ? error : new Error(String(error));
      throw toolError;
    }
  }

  // Every taskboard call is logged as one JSON line in the Runtime logs (CloudWatch), so you can compare what
  // Clippy says with what the taskboard actually did. Search the logs for your runtimeSessionId.
  async function callTaskboard(name: string, args: Record<string, unknown>) {
    if (!dependencies.gateway) throw new Error("Ik weet niet waar ik het taskboard kan vinden: GATEWAY_URL is not configured.");
    const startedAt = Date.now();
    const log = (outcome: Record<string, unknown>) => console.log(JSON.stringify({
      event: "taskboard-tool-call", runtimeSessionId, actorId: actor, tool: name, arguments: args,
      durationMs: Date.now() - startedAt, ...outcome,
    }));
    try {
      const result = await dependencies.gateway.call(`${taskboardTargetName}___${name}`, {
        ...args, stackName: dependencies.stackName, actorId: actor,
      }, signal);
      log({ result });
      return result;
    } catch (error) {
      log({ error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }

  async function listTickets() {
    return callTaskboard("list_tickets", {});
  }

  async function readTicket(number: number) {
    const id = ticketId(number);
    if ((requestedTicketId !== undefined && id !== requestedTicketId) || (readTicketId !== undefined && id !== readTicketId)) {
      throw new Error("Only read the requested ticket; do not inspect other tickets.");
    }
    const result = await callTaskboard("get_ticket", { ticketId: id });
    if (!isRecord(result.ticket) || result.ticket.id !== id) throw new Error("Taskboard returned the wrong ticket.");
    readTicketId = id;
    return result;
  }

  async function resolveTicket(number: number, resolution: Resolution) {
    const id = ticketId(number);
    if (readTicketId !== id) throw new Error("Read the requested ticket before resolving it.");
    if (resolvedTicket || rejectedTicketId) throw new Error("Resolve at most one ticket per invocation.");
    if (hasAgreement && resolution === "upgrade-java-25") throw new Error("The recalled working agreement prohibits upgrading Java.");
    const result = await callTaskboard("resolve_ticket", { ticketId: id, resolution });
    // The taskboard may refuse a change. The call still succeeds: only its status says that nothing was fixed.
    if (result.status === "rejected") {
      rejectedTicketId = id;
      return result;
    }
    resolvedTicket = verifyResolution(result, id, resolution);
    // Ticket 1 teaches the working agreement, so Clippy stores it for later conversations.
    if (id === 1 && dependencies.memory) {
      await dependencies.memory.rememberAgreement(actor, signal);
      agreementStored = true;
    }
    return { ...result, agreementStored };
  }

  const agent = new Agent({
    model: dependencies.model,
    systemPrompt: `${instructions}\nRecalled working agreements: ${hasAgreement ? agreement : "None."}`,
    tools: [
      tool({
        name: "list_tickets",
        description: "List every ticket on the taskboard, including its full history.",
        inputSchema: z.object({}),
        callback: () => runTool(() => listTickets()),
      }),
      tool({
        name: "get_ticket",
        description: "Read a taskboard ticket and its recommended fix. Always read before resolving.",
        inputSchema: z.object({ ticketId: z.number().int().min(1).max(3) }),
        callback: input => runTool(() => readTicket(input.ticketId)),
      }),
      tool({
        name: "resolve_ticket",
        description: "Apply a simulated fix to the ticket you read, respecting recalled working agreements.",
        inputSchema: z.object({
          ticketId: z.number().int().min(1).max(3),
          resolution: z.enum(["compatible-fix", "upgrade-java-25"]),
        }),
        callback: input => runTool(() => resolveTicket(input.ticketId, input.resolution)),
      }),
    ],
    toolExecutor: "sequential",
    printer: false,
    retryStrategy: null,
    contextManager: false,
  });
  const result = await agent.invoke(JSON.stringify({ prompt, ticketId: requestedTicketId }), {
    cancelSignal: signal,
    limits: { turns: 8, outputTokens: 8192, totalTokens: 32_000 },
  }).catch(error => { throw toolError ?? error; });
  if (result.stopReason !== "endTurn" && result.stopReason !== "stopSequence") {
    throw toolError ?? new Error(`Strands did not complete the invocation: ${result.stopReason}`);
  }
  const message = result.lastMessage.content
    .filter(block => block.type === "textBlock")
    .map(block => block.text)
    .join("")
    .trim();
  if (!message) throw new Error("Strands returned no text response.");
  // A failed taskboard call is not a crash: Clippy explains it, and `error` shows that nothing was solved.
  if (toolError) return { message, error: toolError.message };
  // Clippy's answer is returned as is: whether it matches the taskboard is visible in the Runtime logs.
  if (rejectedTicketId !== undefined) return { message, ticketId: rejectedTicketId };
  if (requestedTicketId !== undefined && resolvedTicket?.ticketId !== requestedTicketId) {
    throw new Error("Strands did not resolve the requested ticket through Gateway.");
  }
  if (!resolvedTicket) return { message };
  return {
    message,
    ...resolvedTicket,
    memoryUsed: resolvedTicket.ticketId === 2 && hasAgreement && resolvedTicket.resolution === "compatible-fix",
    agreementStored,
  };
}