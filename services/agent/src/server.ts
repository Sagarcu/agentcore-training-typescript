import { createServer } from "node:http";
import { BedrockAgentCoreClient } from "@aws-sdk/client-bedrock-agentcore";
import { BedrockModel } from "@strands-agents/sdk/models/bedrock";
import { InputError } from "../../../shared/contracts.js";
import { invokeAgent, type AgentDependencies } from "./agent.js";
import { GatewayClient } from "./gateway.js";
import { AgreementMemory } from "./memory.js";

// AgentCore Runtime HTTP contract: listen on 0.0.0.0:8080 with GET /ping and POST /invocations.
export function createAgentServer(dependencies: AgentDependencies) {
  return createServer(async (request, response) => {
    response.setHeader("content-type", "application/json");
    if (request.method === "GET" && request.url === "/ping") {
      response.end(JSON.stringify({ status: "Healthy" }));
      return;
    }
    if (request.method !== "POST" || request.url !== "/invocations") {
      response.writeHead(404).end(JSON.stringify({ error: "Not found" }));
      return;
    }
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > 16_384) throw new InputError("Request exceeds 16 KiB.");
        chunks.push(buffer);
      }
      let input: unknown;
      try {
        input = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
      } catch {
        throw new InputError("Request body must be valid JSON.");
      }
      // AgentCore Runtime sends the session ID of the current conversation in this header.
      const sessionHeader = request.headers["x-amzn-bedrock-agentcore-runtime-session-id"];
      const runtimeSessionId = typeof sessionHeader === "string" && sessionHeader ? sessionHeader : undefined;
      response.end(JSON.stringify(await invokeAgent(input, dependencies, runtimeSessionId)));
    } catch (error) {
      console.error("Invocation failed", error);
      response.writeHead(error instanceof InputError ? 400 : 500).end(JSON.stringify({
        error: error instanceof InputError ? error.message : "Clippy invocation failed. Check the Runtime CloudWatch logs.",
      }));
    }
  });
}

if (require.main === module) {
  const region = process.env.TRAINING_REGION ?? process.env.AWS_REGION;
  if (!region) throw new Error("TRAINING_REGION or AWS_REGION must be set.");
  const modelId = process.env.BEDROCK_MODEL_ID;
  if (!modelId) throw new Error("BEDROCK_MODEL_ID must be set.");
  const stackName = process.env.STACK_NAME;
  if (!stackName) throw new Error("STACK_NAME must be set.");
  const dependencies: AgentDependencies = {
    stackName,
    model: new BedrockModel({ region, modelId, temperature: 0, maxTokens: 1024 }),
    ...(process.env.GATEWAY_URL ? { gateway: new GatewayClient(process.env.GATEWAY_URL, region) } : {}),
    // Clippy only gets Memory when the stack passes MEMORY_ID; otherwise he forgets everything between conversations.
    ...(process.env.MEMORY_ID ? { memory: new AgreementMemory(new BedrockAgentCoreClient({ region }), process.env.MEMORY_ID) } : {}),
  };
  createAgentServer(dependencies).listen(8080, "0.0.0.0", () => console.log("Clippy Ultra listening on port 8080"));
}
