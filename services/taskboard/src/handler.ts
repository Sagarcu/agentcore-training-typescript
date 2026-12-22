import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { taskboardKey, isRecord, ticket3Rejection, ticketId, tickets } from "../../../shared/contracts.js";

const database = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const initialState = { javaVersion: 21, ticket1: "open", ticket2: "open", ticket3: "open" };

// A long, simulated comment history per ticket, so that fetching the whole board costs noticeably more tokens.
function ticketHistory(id: number) {
  return Array.from({ length: 25 }, (_, index) => ({
    author: index % 2 === 0 ? "reporter" : "developer",
    comment: `Update ${index + 1} on ticket ${id}: reproduced the issue again on the acceptance environment and attached the full log output for further analysis.`,
  }));
}

// The Gateway passes the tool name ("<target>___<tool>") in the Lambda client context.
export function parseTool(event: unknown, toolName: unknown) {
  if (!isRecord(event)) throw new Error("Taskboard input must be an object.");
  if (toolName !== "taskboard___get_ticket" && toolName !== "taskboard___resolve_ticket" && toolName !== "taskboard___list_tickets") {
    throw new Error(`Unknown Gateway tool: ${String(toolName)}`);
  }
  const actor = taskboardKey(event.stackName, event.actorId);
  if (toolName === "taskboard___list_tickets") return { actor, operation: "list" as const };
  const id = ticketId(event.ticketId);
  if (toolName === "taskboard___get_ticket") return { actor, id, operation: "read" as const };
  if (event.resolution !== "compatible-fix" && event.resolution !== "upgrade-java-25") {
    throw new Error("Unknown ticket resolution.");
  }
  if (id === 1 && event.resolution !== "compatible-fix") {
    throw new Error("Ticket 1 must be resolved without upgrading Java.");
  }
  return { actor, id, operation: "resolve" as const, resolution: event.resolution };
}

export async function handler(event: unknown, context: { clientContext?: { custom?: Record<string, unknown> } }) {
  try {
    const tool = parseTool(event, context.clientContext?.custom?.["bedrockAgentCoreToolName"]);
    const table = process.env.TASKBOARD_TABLE;
    if (!table) throw new Error("TASKBOARD_TABLE is not configured.");
    const current = async () => {
      const state = await database.send(new GetCommand({ TableName: table, Key: { actorId: tool.actor }, ConsistentRead: true }));
      return { ...initialState, ...state.Item };
    };
    // Assignment 5: the whole board, including the history of every ticket. Useful for an overview, but a lot of
    // data (and tokens) when you only need one ticket.
    if (tool.operation === "list") return { tickets: Object.values(tickets).map(ticket => ({ ...ticket, history: ticketHistory(ticket.id) })), state: await current() };
    if (tool.operation === "read") return { ticket: tickets[tool.id], state: await current() };

    // Ticket 3 is never changed. The call itself succeeds, so only the status tells that nothing was fixed.
    if (tool.id === 3) {
      const rejected = { ticketId: 3, resolution: tool.resolution, status: "rejected", reason: ticket3Rejection, state: await current() };
      console.log(JSON.stringify({ event: "ticket-rejected", actor: tool.actor, ...rejected }));
      return rejected;
    }

    const upgrade = tool.resolution === "upgrade-java-25";
    let updateExpression = "SET ticket1 = :solved, javaVersion = :java, updatedAt = :now";
    if (tool.id === 2) updateExpression = "SET ticket2 = :solved, javaVersion = :java, updatedAt = :now";
    if (upgrade) updateExpression = "SET ticket2 = :solved, ticket1 = :regressed, javaVersion = :java, updatedAt = :now";
    const result = await database.send(new UpdateCommand({
      TableName: table,
      Key: { actorId: tool.actor },
      UpdateExpression: updateExpression,
      ExpressionAttributeValues: {
        ":solved": "solved",
        ":java": upgrade ? 25 : 21,
        ":now": new Date().toISOString(),
        ...(upgrade ? { ":regressed": "regressed" } : {}),
      },
      ReturnValues: "ALL_NEW",
    }));
    if (!result.Attributes) throw new Error("Taskboard update did not return persisted state.");
    return { ticketId: tool.id, resolution: tool.resolution, status: "solved", state: { ...initialState, ...result.Attributes } };
  } catch (error) {
    console.error("Taskboard operation failed", error);
    throw error;
  }
}