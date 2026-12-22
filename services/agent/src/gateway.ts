import { randomUUID } from "node:crypto";
import { Sha256 } from "@aws-crypto/sha256-js";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { HttpRequest } from "@smithy/protocol-http";
import { SignatureV4 } from "@smithy/signature-v4";
import { isRecord } from "../../../shared/contracts.js";

// A small MCP client for AgentCore Gateway. Every request is signed with the Runtime role (AWS SigV4),
// because the Gateway only accepts callers with IAM permission to invoke it.
export class GatewayClient {
  private readonly signer: SignatureV4;
  private readonly url: URL;

  constructor(url: string, region: string) {
    this.url = new URL(url);
    this.signer = new SignatureV4({
      credentials: defaultProvider(), region, service: "bedrock-agentcore", sha256: Sha256,
    });
  }

  private async rpc(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const request = await this.signer.sign(new HttpRequest({
      protocol: this.url.protocol,
      hostname: this.url.hostname,
      path: this.url.pathname,
      method: "POST",
      headers: {
        host: this.url.host,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-03-26",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: randomUUID(), method, params }),
    }));
    const response = await fetch(this.url, {
      method: request.method, headers: request.headers, body: request.body,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Gateway HTTP ${response.status}: ${text}`);
    let message: unknown;
    if (response.headers.get("content-type")?.includes("text/event-stream")) {
      const data = text.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim());
      message = data.map(line => JSON.parse(line) as unknown).find(value => isRecord(value) && ("result" in value || "error" in value));
    } else {
      message = JSON.parse(text) as unknown;
    }
    if (!isRecord(message)) throw new Error("Gateway returned an invalid JSON-RPC response.");
    if (message.error) throw new Error(`Gateway JSON-RPC error: ${JSON.stringify(message.error)}`);
    if (!isRecord(message.result)) throw new Error("Gateway response has no result.");
    return message.result;
  }

  async call(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> {
    await this.rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "clippy-ultra", version: "1.0.0" },
    }, signal);
    const tools = await this.rpc("tools/list", {}, signal);
    const tool = Array.isArray(tools.tools) ? tools.tools.find(item => isRecord(item) && item.name === name) : undefined;
    if (!isRecord(tool)) {
      throw new Error(`Gateway tool ${name} is missing. The Gateway offers: ${JSON.stringify(Array.isArray(tools.tools) ? tools.tools.map(item => isRecord(item) ? item.name : item) : [])}`);
    }
    // Like any MCP client, only send the arguments that the tool's input schema declares.
    const schema = isRecord(tool.inputSchema) && isRecord(tool.inputSchema.properties) ? tool.inputSchema.properties : {};
    const declared = Object.fromEntries(Object.entries(args).filter(([key]) => key in schema));
    const result = await this.rpc("tools/call", { name, arguments: declared }, signal);
    if (result.isError === true) throw new Error(`Taskboard tool failed: ${JSON.stringify(result.content)}`);
    if (isRecord(result.structuredContent)) return result.structuredContent;
    if (!Array.isArray(result.content)) throw new Error("Gateway tool has no content.");
    const text = result.content.find(item => isRecord(item) && item.type === "text" && typeof item.text === "string");
    if (!isRecord(text) || typeof text.text !== "string") throw new Error("Gateway tool returned no JSON text.");
    const parsed: unknown = JSON.parse(text.text);
    if (!isRecord(parsed)) throw new Error("Gateway tool returned invalid taskboard data.");
    return parsed;
  }
}