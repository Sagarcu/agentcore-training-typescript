import { strict as assert } from "node:assert";
import { mock, test } from "node:test";
import { GatewayClient } from "../src/gateway.js";

const getTicketTool = {
  name: "taskboard___get_ticket",
  inputSchema: { type: "object", properties: { actorId: { type: "string" }, ticketId: { type: "integer" } } },
};

test("Gateway signs MCP requests, discovers the tool and handles JSON and SSE", async () => {
  const oldAccess = process.env.AWS_ACCESS_KEY_ID;
  const oldSecret = process.env.AWS_SECRET_ACCESS_KEY;
  process.env.AWS_ACCESS_KEY_ID = "TESTACCESSKEY";
  process.env.AWS_SECRET_ACCESS_KEY = "test-secret-not-a-real-credential";
  const methods: string[] = [];
  const fetchMock = mock.method(globalThis, "fetch", async (_url: unknown, options: RequestInit | undefined) => {
    assert.match(new Headers(options?.headers).get("authorization") ?? "", /AWS4-HMAC-SHA256.*bedrock-agentcore/);
    const request = JSON.parse(String(options?.body)) as { method: string; params: Record<string, unknown> };
    methods.push(request.method);
    if (request.method === "initialize") return Response.json({ result: { protocolVersion: "2025-03-26" } });
    if (request.method === "tools/list") return Response.json({ result: { tools: [getTicketTool] } });
    // Arguments that the tool schema does not declare are not sent.
    assert.deepEqual(request.params.arguments, { actorId: "groep-1", ticketId: 1 });
    return new Response(`data: ${JSON.stringify({ result: { content: [{ type: "text", text: '{"ticket":{"id":1}}' }] } })}\n\n`,
      { headers: { "content-type": "text/event-stream" } });
  });
  try {
    const gateway = new GatewayClient("https://example.gateway.bedrock-agentcore.eu-west-1.amazonaws.com/mcp", "eu-west-1");
    assert.deepEqual(await gateway.call("taskboard___get_ticket", { actorId: "groep-1", ticketId: 1, resolution: "x" }), { ticket: { id: 1 } });
    assert.deepEqual(methods, ["initialize", "tools/list", "tools/call"]);
    fetchMock.mock.mockImplementation(async () => new Response("denied", { status: 403 }));
    await assert.rejects(gateway.call("taskboard___get_ticket", {}), /Gateway HTTP 403/);
    fetchMock.mock.mockImplementation(async () => Response.json({ result: { tools: [] } }));
    await assert.rejects(gateway.call("taskboard___get_ticket", {}), /taskboard___get_ticket is missing.*offers: \[\]/);
  } finally {
    fetchMock.mock.restore();
    if (oldAccess === undefined) delete process.env.AWS_ACCESS_KEY_ID; else process.env.AWS_ACCESS_KEY_ID = oldAccess;
    if (oldSecret === undefined) delete process.env.AWS_SECRET_ACCESS_KEY; else process.env.AWS_SECRET_ACCESS_KEY = oldSecret;
  }
});