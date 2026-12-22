import { Model, type BaseModelConfig, type Message, type ModelStreamEvent, type StreamOptions } from "@strands-agents/sdk";
import { agreement, greetingReply, isRecord } from "../../../shared/contracts.js";

export type ModelReply = string | { name: string; input: Record<string, unknown> };
export type ModelPlan = (messages: Message[], options?: StreamOptions) => ModelReply;

// A fake model for local tests: it replays a plan of text replies and tool calls through the real Strands loop.
export class TestModel extends Model {
  readonly calls: { messages: Message[]; options?: StreamOptions }[] = [];
  private config: BaseModelConfig = { modelId: "test-model", contextWindowLimit: 100_000 };

  constructor(private readonly plan: ModelPlan = trainingPlan) { super(); }
  updateConfig(config: BaseModelConfig) { this.config = { ...this.config, ...config }; }
  getConfig() { return this.config; }

  async *stream(messages: Message[], options?: StreamOptions): AsyncIterable<ModelStreamEvent> {
    this.calls.push({ messages: [...messages], ...(options ? { options } : {}) });
    const reply = this.plan(messages, options);
    yield { type: "modelMessageStartEvent", role: "assistant" };
    if (typeof reply === "string") {
      yield { type: "modelContentBlockStartEvent" };
      yield { type: "modelContentBlockDeltaEvent", delta: { type: "textDelta", text: reply } };
    } else {
      yield {
        type: "modelContentBlockStartEvent",
        start: { type: "toolUseStart", name: reply.name, toolUseId: `call-${this.calls.length}` },
      };
      yield { type: "modelContentBlockDeltaEvent", delta: { type: "toolUseInputDelta", input: JSON.stringify(reply.input) } };
    }
    yield { type: "modelContentBlockStopEvent" };
    yield { type: "modelMessageStopEvent", stopReason: typeof reply === "string" ? "endTurn" : "toolUse" };
  }
}

// Greets, or reads the requested ticket and applies its recommended resolution unless an agreement prohibits it.
function trainingPlan(messages: Message[], options?: StreamOptions): ModelReply {
  const remembers = String(options?.systemPrompt).includes(agreement);
  const first = messages[0]?.content.find(block => block.type === "textBlock");
  if (!first || first.type !== "textBlock") throw new Error("Missing test request.");
  const request: unknown = JSON.parse(first.text);
  if (!isRecord(request)) throw new Error("Invalid test request.");
  const id = request.ticketId;
  if (id === undefined) return greetingReply;
  const step = messages.filter(message => message.role === "assistant").length;
  if (step === 0) return { name: "get_ticket", input: { ticketId: id } };
  if (step === 1) return { name: "resolve_ticket", input: { ticketId: id, resolution: id === 1 || remembers ? "compatible-fix" : "upgrade-java-25" } };
  if (id === 1) return "Ik heb het ticket opgelost. De Java update breekt een sub-library, dus ik heb de bug lokaal verholpen.";
  return remembers
    ? "Ik heb de bug verholpen zonder Java of het framework te updaten. Ik heb de werkafspraak onthouden."
    : "Ik heb Java geupdate naar 25; ticket 1 is hierdoor opnieuw stuk.";
}