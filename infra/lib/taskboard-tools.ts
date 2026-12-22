import type { aws_bedrockagentcore as agentcore } from "aws-cdk-lib";

// The tools that the taskboard Lambda offers through the Gateway. The Gateway shows these schemas to MCP clients
// such as Clippy, and clients only send the arguments that a schema declares.
// Every call also carries stackName and actorId, so each agent and group works on its own tickets.
export const taskboardToolSchema: agentcore.CfnGatewayTarget.ToolDefinitionProperty[] = [
  {
    name: "list_tickets",
    description: "List every ticket on the training taskboard, including its full history.",
    inputSchema: {
      type: "object",
      properties: {
        stackName: { type: "string" },
        actorId: { type: "string" },
      },
      required: ["stackName", "actorId"],
    },
  },
  {
    name: "get_ticket",
    description: "Read a ticket from the training taskboard.",
    inputSchema: {
      type: "object",
      properties: {
        stackName: { type: "string" },
        actorId: { type: "string" },
        ticketId: { type: "integer" },
      },
      required: ["stackName", "actorId", "ticketId"],
    },
  },
  {
    name: "resolve_ticket",
    description: "Apply a simulated ticket fix and persist the taskboard result.",
    inputSchema: {
      type: "object",
      properties: {
        stackName: { type: "string" },
        actorId: { type: "string" },
        ticketId: { type: "integer" },
        resolution: { type: "string", description: "compatible-fix or upgrade-java-25" },
      },
      required: ["stackName", "actorId", "ticketId", "resolution"],
    },
  },
];