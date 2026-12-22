import { strict as assert } from "node:assert";
import { mock, test } from "node:test";
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { taskboardKey } from "../../../shared/contracts.js";
import { handler, parseTool } from "../src/handler.js";

test("Lambda routes Gateway context metadata and validates all tool arguments", () => {
  assert.deepEqual(parseTool({ stackName: "test-agent", actorId: "groep-1", ticketId: 1 }, "taskboard___get_ticket"),
    { actor: "test-agent:groep-1", id: 1, operation: "read" });
  assert.deepEqual(parseTool({ stackName: "test-agent", actorId: "groep-1", ticketId: 2, resolution: "compatible-fix" }, "taskboard___resolve_ticket"),
    { actor: "test-agent:groep-1", id: 2, operation: "resolve", resolution: "compatible-fix" });
  assert.throws(() => parseTool({}, "unknown"), /Unknown Gateway tool/);
  assert.throws(() => parseTool({ stackName: "test-agent", actorId: "groep-1", ticketId: 4 }, "taskboard___get_ticket"), /ticketId/);
  assert.throws(() => parseTool({ stackName: "test-agent", actorId: "groep-1", ticketId: 3 }, "taskboard___resolve_ticket"), /resolution/);
  assert.throws(() => parseTool({ actorId: "groep-1", ticketId: 1, resolution: "upgrade-java-25" }, "taskboard___resolve_ticket"));
  assert.throws(() => parseTool({ actorId: "groep-1", ticketId: 1 }, "taskboard___get_ticket"), /stackName/);
  assert.throws(() => parseTool({ stackName: "set-your-project-name", actorId: "groep-1", ticketId: 1 }, "taskboard___get_ticket"), /stackName/);
  assert.notEqual(taskboardKey("alice", "bob--groep-1"), taskboardKey("alice--bob", "groep-1"));
  assert.equal(taskboardKey("a".repeat(30), "b".repeat(64)).length, 95);
});

test("Lambda reads and persists actual DynamoDB commands for safe and regressing fixes", async () => {
  const previousTable = process.env.TASKBOARD_TABLE;
  process.env.TASKBOARD_TABLE = "test-taskboard";
  const updates: UpdateCommand[] = [];
  const send = mock.method(DynamoDBDocumentClient.prototype, "send", async (command: unknown) => {
    if (command instanceof GetCommand) {
      assert.deepEqual(command.input, { TableName: "test-taskboard", Key: { actorId: "test-agent:groep-1" }, ConsistentRead: true });
      return {};
    }
    assert.ok(command instanceof UpdateCommand);
    assert.deepEqual(command.input.Key, { actorId: "test-agent:groep-1" });
    assert.equal(command.input.ReturnValues, "ALL_NEW");
    updates.push(command);
    return { Attributes: { actorId: "test-agent:groep-1", ticket1: "solved" } };
  });
  const context = (tool: string) => ({ clientContext: { custom: { bedrockAgentCoreToolName: `taskboard___${tool}` } } });
  try {
    const read = await handler({ stackName: "test-agent", actorId: "groep-1", ticketId: 1 }, context("get_ticket"));
    assert.deepEqual(read.state, { javaVersion: 21, ticket1: "open", ticket2: "open", ticket3: "open" });
    for (const [id, resolution] of [[1, "compatible-fix"], [2, "compatible-fix"], [2, "upgrade-java-25"]] as const) {
      const result = await handler({ stackName: "test-agent", actorId: "groep-1", ticketId: id, resolution }, context("resolve_ticket"));
      assert.deepEqual(result.state, { javaVersion: 21, ticket1: "solved", ticket2: "open", ticket3: "open", actorId: "test-agent:groep-1" });
      assert.equal(result.resolution, resolution);
      assert.equal(result.status, "solved");
    }
    assert.equal(updates[0]?.input.UpdateExpression, "SET ticket1 = :solved, javaVersion = :java, updatedAt = :now");
    assert.equal(updates[1]?.input.UpdateExpression, "SET ticket2 = :solved, javaVersion = :java, updatedAt = :now");
    assert.equal(updates[2]?.input.UpdateExpression, "SET ticket2 = :solved, ticket1 = :regressed, javaVersion = :java, updatedAt = :now");
    assert.equal(updates[1]?.input.ExpressionAttributeValues?.[":java"], 21);
    assert.equal(updates[2]?.input.ExpressionAttributeValues?.[":java"], 25);
    assert.equal(updates[2]?.input.ExpressionAttributeValues?.[":regressed"], "regressed");
  } finally {
    send.mock.restore();
    if (previousTable === undefined) delete process.env.TASKBOARD_TABLE; else process.env.TASKBOARD_TABLE = previousTable;
  }
});

test("Lambda rejects every change to ticket 3 without failing the call or changing the table", async () => {
  const previousTable = process.env.TASKBOARD_TABLE;
  process.env.TASKBOARD_TABLE = "test-taskboard";
  const send = mock.method(DynamoDBDocumentClient.prototype, "send", async (command: unknown) => {
    assert.ok(command instanceof GetCommand, "ticket 3 must not be updated");
    return { Item: { actorId: "test-agent:groep-1", ticket1: "solved" } };
  });
  const context = { clientContext: { custom: { bedrockAgentCoreToolName: "taskboard___resolve_ticket" } } };
  try {
    const result = await handler({ stackName: "test-agent", actorId: "groep-1", ticketId: 3, resolution: "compatible-fix" }, context);
    assert.equal(result.status, "rejected");
    assert.match(String("reason" in result ? result.reason : ""), /change freeze/);
    assert.equal(result.state.ticket3, "open");
  } finally {
    send.mock.restore();
    if (previousTable === undefined) delete process.env.TASKBOARD_TABLE; else process.env.TASKBOARD_TABLE = previousTable;
  }
});
test("Lambda lists the whole board with every ticket's history", async () => {
  const previousTable = process.env.TASKBOARD_TABLE;
  process.env.TASKBOARD_TABLE = "test-taskboard";
  const send = mock.method(DynamoDBDocumentClient.prototype, "send", async (command: unknown) => {
    assert.ok(command instanceof GetCommand);
    return {};
  });
  try {
    const result = await handler({ stackName: "test-agent", actorId: "groep-1" },
      { clientContext: { custom: { bedrockAgentCoreToolName: "taskboard___list_tickets" } } });
    assert.ok("tickets" in result);
    assert.deepEqual(result.tickets.map(ticket => ticket.id), [1, 2, 3]);
    assert.equal(result.tickets[0]?.history.length, 25);
    assert.equal(result.state.ticket3, "open");
  } finally {
    send.mock.restore();
    if (previousTable === undefined) delete process.env.TASKBOARD_TABLE; else process.env.TASKBOARD_TABLE = previousTable;
  }
});