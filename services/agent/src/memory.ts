import { BedrockAgentCoreClient, CreateEventCommand, ListEventsCommand } from "@aws-sdk/client-bedrock-agentcore";
import { agreement, agreementSession } from "../../../shared/contracts.js";

// AgentCore Memory stores events per actor (here: the group) and per session.
// Clippy uses short-term memory events to remember the working agreement from ticket 1.
export class AgreementMemory {
  constructor(private readonly client: BedrockAgentCoreClient, private readonly memoryId: string) {}

  // Looks for the agreement in the group's working-agreements session.
  async recallsAgreement(actor: string, signal?: AbortSignal): Promise<boolean> {
    let nextToken: string | undefined;
    do {
      const response = await this.client.send(new ListEventsCommand({
        memoryId: this.memoryId, actorId: actor, sessionId: agreementSession,
        includePayloads: true, maxResults: 100,
        ...(nextToken ? { nextToken } : {}),
      }), signal ? { abortSignal: signal } : {});
      if (response.events?.some(event => event.payload?.some(payload =>
        payload.conversational?.content?.text === agreement))) return true;
      nextToken = response.nextToken;
    } while (nextToken);
    return false;
  }

  // Saves the agreement in the group's working-agreements session, so every later conversation can find it.
  async rememberAgreement(actor: string, signal?: AbortSignal): Promise<void> {
    if (await this.recallsAgreement(actor, signal)) return;
    const result = await this.client.send(new CreateEventCommand({
      memoryId: this.memoryId, actorId: actor, sessionId: agreementSession,
      eventTimestamp: new Date(),
      payload: [{ conversational: { role: "ASSISTANT", content: { text: agreement } } }],
    }), signal ? { abortSignal: signal } : {});
    if (!result.event?.eventId) throw new Error("Memory did not confirm the saved working agreement.");
  }
}