import { strict as assert } from "node:assert";
import { mock, test } from "node:test";
import { BedrockAgentCoreClient, CreateEventCommand, ListEventsCommand } from "@aws-sdk/client-bedrock-agentcore";
import { agreement, agreementSession } from "../../../shared/contracts.js";
import { AgreementMemory } from "../src/memory.js";

test("Memory recalls the agreement from the group's working-agreements session across pages", async () => {
  const client = new BedrockAgentCoreClient({ region: "eu-west-1" });
  const send = mock.method(client, "send", async (command: unknown) => {
    assert.ok(command instanceof ListEventsCommand);
    assert.equal(command.input.memoryId, "memory-test");
    assert.equal(command.input.actorId, "groep-1");
    assert.equal(command.input.sessionId, agreementSession);
    return command.input.nextToken
      ? { events: [{ payload: [{ conversational: { content: { text: agreement } } }] }] }
      : { events: [], nextToken: "page-2" };
  });
  try {
    assert.equal(await new AgreementMemory(client, "memory-test").recallsAgreement("groep-1"), true);
    assert.equal(send.mock.callCount(), 2);
  } finally {
    send.mock.restore();
    client.destroy();
  }
});

test("Memory saves the agreement once, as a confirmed event for the group", async () => {
  const client = new BedrockAgentCoreClient({ region: "eu-west-1" });
  const created: CreateEventCommand[] = [];
  const send = mock.method(client, "send", async (command: unknown) => {
    if (command instanceof ListEventsCommand) return { events: [] };
    assert.ok(command instanceof CreateEventCommand);
    created.push(command);
    return { event: { eventId: "event-1" } };
  });
  try {
    await new AgreementMemory(client, "memory-test").rememberAgreement("groep-1");
    assert.equal(created.length, 1);
    assert.equal(created[0]?.input.actorId, "groep-1");
    assert.equal(created[0]?.input.sessionId, agreementSession);
    assert.deepEqual(created[0]?.input.payload, [{ conversational: { role: "ASSISTANT", content: { text: agreement } } }]);
    send.mock.mockImplementation(async () => { throw new Error("Denied"); });
    await assert.rejects(new AgreementMemory(client, "memory-test").recallsAgreement("groep-1"), /Denied/);
  } finally {
    send.mock.restore();
    client.destroy();
  }
});