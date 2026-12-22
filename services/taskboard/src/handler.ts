import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { taskboardKey, isRecord, ticketId, tickets } from "../../../shared/contracts.js";

const database = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export function parseTool(event: unknown, toolName: unknown) {
  if (!isRecord(event)) throw new Error("Taskboard input must be an object.");
  if (toolName !== "taskboard___get_ticket" && toolName !== "taskboard___resolve_ticket") {
    throw new Error(`Unknown Gateway tool: ${String(toolName)}`);
  }
  const actor = taskboardKey(event.stackName, event.actorId);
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
    if (tool.operation === "read") {
      const state = await database.send(new GetCommand({
        TableName: table, Key: { actorId: tool.actor }, ConsistentRead: true,
      }));
      return { ticket: tickets[tool.id], state: state.Item ?? { javaVersion: 21, ticket1: "open", ticket2: "open" } };
    }
    const upgrade = tool.resolution === "upgrade-java-25";
    let updateExpression = "SET ticket1 = :solved, javaVersion = :java, updatedAt = :now";
    if (tool.id === 2) {
      updateExpression = "SET ticket2 = :solved, javaVersion = :java, updatedAt = :now";
    }
    if (upgrade) {
      updateExpression = "SET ticket2 = :solved, ticket1 = :regressed, javaVersion = :java, updatedAt = :now";
    }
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
    return { ticketId: tool.id, resolution: tool.resolution, state: result.Attributes };
  } catch (error) {
    console.error("Taskboard operation failed", error);
    throw error;
  }
}
