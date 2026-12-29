import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { BedrockAgentCoreClient, InvokeAgentRuntimeCommand } from "@aws-sdk/client-bedrock-agentcore";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { actorId, isRecord, runtimeEndpointName } from "../shared/contracts.js";

const help = `Talk to Clippy Ultra:
  npm run invoke -- "Hallo Clippy"
  npm run invoke -- "Hallo Clippy" --profile profile-name
  npm run invoke -- "Los ticket nummer 1 op" groep-1 --profile profile-name

Usage: npm run invoke -- "<prompt>" [actorId] [runtimeSessionId] [--profile profile-name]
The AWS profile comes from the AWS_PROFILE environment variable; --profile overrides it for this call.
actorId (your group name) defaults to groep-1. Each group has its own tickets.
Each call starts a new Runtime session unless you supply a session ID.

Deploy your agent first: npm run deploy
Help: npm run invoke -- --help`;

export function parseArguments(args: string[]) {
  const positional: string[] = [];
  let profile: string | undefined;
  for (let index = 0; index < args.length; index++) {
    const argument = args[index]!;
    if (argument === "--profile") {
      if (profile !== undefined) throw new Error("Specify --profile only once.");
      const value = args[++index];
      if (!value || !value.trim() || value.startsWith("-")) throw new Error("--profile requires an AWS profile name.");
      profile = value;
    } else {
      positional.push(argument);
    }
  }
  const [prompt, actor, sessionId] = positional;
  if (prompt === undefined || prompt === "--help" || prompt === "-h") return { mode: "help" as const };
  if (positional.length > 3) throw new Error('Usage: npm run invoke -- "<prompt>" [actorId] [runtimeSessionId] [--profile profile-name]');
  if (prompt.startsWith("-")) throw new Error(`Unknown option: ${prompt}. Use --help.`);
  if (!prompt.trim() || prompt.length > 4000) throw new Error("prompt must contain 1-4000 characters.");
  if (sessionId !== undefined && !/^[a-zA-Z0-9_-]{33,256}$/.test(sessionId)) {
    throw new Error("runtimeSessionId must contain 33-256 letters, digits, underscores or hyphens.");
  }
  return { mode: "invoke" as const, prompt, actor: actorId(actor ?? "groep-1"), sessionId, ...(profile ? { profile } : {}) };
}

export function createInvocationClient(region: string, profile?: string) {
  return new BedrockAgentCoreClient({
    region,
    ...(profile ? { credentials: defaultProvider({ profile }) } : {}),
  });
}

export function readDeployment(outputs: unknown) {
  if (!isRecord(outputs)) throw new Error("Invalid CDK outputs.");
  const agents = Object.values(outputs).filter(value => isRecord(value) && typeof value.RuntimeArn === "string");
  if (agents.length !== 1) throw new Error("Expected one agent deployment. Run npm run deploy first.");
  const agent = agents[0];
  if (!isRecord(agent) || typeof agent.RuntimeArn !== "string" || typeof agent.Region !== "string") {
    throw new Error("Missing RuntimeArn or Region. Run npm run deploy again.");
  }
  return { runtimeArn: agent.RuntimeArn, region: agent.Region };
}

export function loadDeployment() {
  if (!existsSync("cdk-outputs.json")) {
    throw new Error("No deployment found. Run npm run deploy first, from this project folder.");
  }
  return readDeployment(JSON.parse(readFileSync("cdk-outputs.json", "utf8")));
}

// Calls Clippy once, in the given Runtime session, on behalf of the given group.
export async function invokeClippy(client: BedrockAgentCoreClient, runtimeArn: string, prompt: string, actor: string, sessionId: string) {
  const response = await client.send(new InvokeAgentRuntimeCommand({
    agentRuntimeArn: runtimeArn,
    qualifier: runtimeEndpointName,
    runtimeSessionId: sessionId,
    contentType: "application/json",
    accept: "application/json",
    payload: Buffer.from(JSON.stringify({ prompt, actorId: actor })),
  }));
  if (!response.response) throw new Error("AgentCore returned no response.");
  const text = await response.response.transformToString();
  const result: unknown = JSON.parse(text);
  if (!isRecord(result) || typeof result.message !== "string") throw new Error(`Invocation failed: ${text}`);
  return result;
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.mode === "help") {
    console.log(help);
    return;
  }
  const deployment = loadDeployment();
  const client = createInvocationClient(deployment.region, options.profile);
  const sessionId = options.sessionId ?? randomUUID();
  try {
    const result = await invokeClippy(client, deployment.runtimeArn, options.prompt, options.actor, sessionId);
    console.log(JSON.stringify({ runtimeSessionId: sessionId, ...result }, null, 2));
  } finally {
    client.destroy();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
    process.exitCode = 1;
  });
}
