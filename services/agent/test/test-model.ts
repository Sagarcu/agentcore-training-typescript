import { Model, type BaseModelConfig, type Message, type ModelStreamEvent, type StreamOptions } from "@strands-agents/sdk";
import { greetingReply } from "../../../shared/contracts.js";

export type ModelPlan = (messages: Message[], options?: StreamOptions) => string;

export class TestModel extends Model {
  readonly calls: { messages: Message[]; options?: StreamOptions }[] = [];
  private config: BaseModelConfig = { modelId: "test-model", contextWindowLimit: 100_000 };

  constructor(private readonly plan: ModelPlan = () => greetingReply) { super(); }
  updateConfig(config: BaseModelConfig) { this.config = { ...this.config, ...config }; }
  getConfig() { return this.config; }

  async *stream(messages: Message[], options?: StreamOptions): AsyncIterable<ModelStreamEvent> {
    this.calls.push({ messages: [...messages], ...(options ? { options } : {}) });
    const reply = this.plan(messages, options);
    yield { type: "modelMessageStartEvent", role: "assistant" };
    yield { type: "modelContentBlockStartEvent" };
    yield { type: "modelContentBlockDeltaEvent", delta: { type: "textDelta", text: reply } };
    yield { type: "modelContentBlockStopEvent" };
    yield { type: "modelMessageStopEvent", stopReason: "endTurn" };
  }
}
