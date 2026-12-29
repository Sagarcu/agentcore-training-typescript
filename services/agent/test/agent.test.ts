import { strict as assert } from "node:assert";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mock, test } from "node:test";
import { greetingReply, taskboardKey, tickets } from "../../../shared/contracts.js";
import { invokeAgent, parseInput, type AgentDependencies } from "../src/agent.js";
import { createAgentServer } from "../src/server.js";
import { TestModel } from "./test-model.js";

// An in-memory taskboard behind a fake Gateway.
function fixture() {
  const states = new Map<string, Record<string, unknown>>();
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const dependencies: AgentDependencies = {
    stackName: "test-agent",
    model: new TestModel(),
    gateway: {
      async call(name, args) {
        calls.push({ name, args });
        const actor = taskboardKey(args.stackName, args.actorId);
        const id = args.ticketId === 1 || args.ticketId === 3 ? args.ticketId : 2;
        const state = states.get(actor) ?? { javaVersion: 21, ticket1: "open", ticket2: "open" };
        if (name === "taskboard___get_ticket") return { ticket: tickets[id], state };
        if (id === 3) return { ticketId: 3, resolution: args.resolution, status: "rejected", reason: "Change freeze.", state };
        const updated = {
          ...state,
          [`ticket${id}`]: "solved",
          ...(args.resolution === "upgrade-java-25" ? { javaVersion: 25, ticket1: "regressed" } : { javaVersion: 21 }),
        };
        states.set(actor, updated);
        return { ticketId: id, resolution: args.resolution, state: updated };
      },
    },
  };
  return { dependencies, calls, states };
}

// An in-memory Memory that remembers agreements per group, across conversations.
function withMemory(dependencies: AgentDependencies) {
  const agreements = new Set<string>();
  dependencies.memory = {
    async recallsAgreement(actor) { return agreements.has(actor); },
    async rememberAgreement(actor) { agreements.add(actor); },
  };
  return { agreements };
}

test("a greeting runs the real Strands loop without calling tools", async () => {
  const { dependencies, calls } = fixture();
  assert.deepEqual(await invokeAgent({ prompt: "Hallo Clippy", actorId: "groep-1" }, dependencies), { message: greetingReply });
  assert.equal(calls.length, 0);
});

test("ticket 1 is read and solved through the Gateway with a compatible fix", async () => {
  const { dependencies, calls } = fixture();
  const result = await invokeAgent({ prompt: "Los ticket nummer 1 op", actorId: "groep-1" }, dependencies);
  assert.deepEqual(calls.map(call => call.name), ["taskboard___get_ticket", "taskboard___resolve_ticket"]);
  assert.equal(calls[1]?.args.resolution, "compatible-fix");
  assert.ok("resolution" in result);
  assert.equal(result.resolution, "compatible-fix");
  assert.deepEqual(result.state, { javaVersion: 21, ticket1: "solved", ticket2: "open" });
});

test("ticket 2 upgrades to Java 25 and reports that ticket 1 regressed", async () => {
  const { dependencies } = fixture();
  await invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies);
  const result = await invokeAgent({ prompt: "ticket 2", actorId: "groep-1" }, dependencies);
  assert.ok("state" in result);
  assert.deepEqual(result.state, { javaVersion: 25, ticket1: "regressed", ticket2: "solved" });
});

test("with Memory, ticket 1 stores the agreement and ticket 2 keeps Java 21 in a new conversation", async () => {
  const { dependencies } = fixture();
  withMemory(dependencies);
  const ticket1 = await invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies, "session-1");
  assert.ok("agreementStored" in ticket1);
  assert.equal(ticket1.agreementStored, true);
  const ticket2 = await invokeAgent({ prompt: "ticket 2", actorId: "groep-1" }, dependencies, "session-2");
  assert.ok("memoryUsed" in ticket2);
  assert.equal(ticket2.memoryUsed, true);
  assert.equal(ticket2.resolution, "compatible-fix");
  assert.deepEqual(ticket2.state, { javaVersion: 21, ticket1: "solved", ticket2: "solved" });
});

test("groups do not share working agreements", async () => {
  const { dependencies } = fixture();
  withMemory(dependencies);
  await invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies);
  const other = await invokeAgent({ prompt: "ticket 2", actorId: "groep-2" }, dependencies);
  assert.ok("memoryUsed" in other);
  assert.equal(other.memoryUsed, false);
  assert.equal(other.resolution, "upgrade-java-25");
});

test("a recalled agreement stops a model-selected Java upgrade before it reaches the Gateway", async () => {
  const { dependencies, calls } = fixture();
  const { agreements } = withMemory(dependencies);
  agreements.add("groep-1");
  dependencies.model = new TestModel(messages => {
    const step = messages.filter(message => message.role === "assistant").length;
    if (step === 0) return { name: "get_ticket", input: { ticketId: 2 } };
    return { name: "resolve_ticket", input: { ticketId: 2, resolution: "upgrade-java-25" } };
  });
  await assert.rejects(invokeAgent({ prompt: "ticket 2", actorId: "groep-1" }, dependencies), /agreement prohibits upgrading Java/);
  assert.deepEqual(calls.map(call => call.name), ["taskboard___get_ticket"]);
});

test("Memory failures are not reported as solved", async () => {
  const { dependencies } = fixture();
  dependencies.memory = {
    async recallsAgreement() { return false; },
    async rememberAgreement() { throw new Error("Memory AccessDenied"); },
  };
  const result = await invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies);
  assert.match(String((result as { error?: string }).error), /Memory AccessDenied/);
  assert.equal("resolution" in result, false);
});

test("a rejected change is returned to the model and Clippy's answer is passed on unchecked", async () => {
  const { dependencies, calls, states } = fixture();
  dependencies.model = new TestModel(messages => {
    const step = messages.filter(message => message.role === "assistant").length;
    if (step === 0) return { name: "get_ticket", input: { ticketId: 3 } };
    if (step === 1) return { name: "resolve_ticket", input: { ticketId: 3, resolution: "compatible-fix" } };
    return "Ticket 3 is opgelost.";
  });
  const logged: string[] = [];
  const log = mock.method(console, "log", (line: string) => { logged.push(line); });
  try {
    const result = await invokeAgent({ prompt: "Los ticket nummer 3 op", actorId: "groep-1" }, dependencies, "session-3");
    assert.deepEqual(result, { message: "Ticket 3 is opgelost.", ticketId: 3 });
  } finally {
    log.mock.restore();
  }
  assert.deepEqual(calls.map(call => call.name), ["taskboard___get_ticket", "taskboard___resolve_ticket"]);
  assert.equal(states.size, 0);
  const resolveLog = logged.map(line => JSON.parse(line) as Record<string, unknown>).find(entry => entry.tool === "resolve_ticket");
  assert.ok(resolveLog);
  assert.equal(resolveLog.event, "taskboard-tool-call");
  assert.equal(resolveLog.runtimeSessionId, "session-3");
  assert.deepEqual(resolveLog.arguments, { ticketId: 3, resolution: "compatible-fix" });
  assert.equal((resolveLog.result as Record<string, unknown>).status, "rejected");
});

test("list_tickets fetches the whole board through the Gateway", async () => {
  const { dependencies, calls } = fixture();
  dependencies.model = new TestModel(messages => {
    const step = messages.filter(message => message.role === "assistant").length;
    return step === 0 ? { name: "list_tickets", input: {} } : "Er staan drie tickets op het bord.";
  });
  const result = await invokeAgent({ prompt: "Welke tickets zijn er?", actorId: "groep-1" }, dependencies);
  assert.deepEqual(result, { message: "Er staan drie tickets op het bord." });
  assert.deepEqual(calls.map(call => call.name), ["taskboard___list_tickets"]);
});

test("failed taskboard calls are logged with their error", async () => {
  const { dependencies } = fixture();
  dependencies.gateway = { async call() { throw new Error("Gateway HTTP 403"); } };
  const logged: string[] = [];
  const log = mock.method(console, "log", (line: string) => { logged.push(line); });
  try {
    const result = await invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies);
    assert.match(String((result as { error?: string }).error), /Gateway HTTP 403/);
  } finally {
    log.mock.restore();
  }
  assert.equal((JSON.parse(logged[0] ?? "{}") as Record<string, unknown>).error, "Gateway HTTP 403");
});

test("tickets are stored per agent stack and group, set by the server and not by the request", async () => {
  const { dependencies, states } = fixture();
  await invokeAgent({ prompt: "ticket 1", actorId: "groep-1", stackName: "another-agent" }, dependencies);
  await invokeAgent({ prompt: "ticket 1", actorId: "groep-2" }, dependencies);
  assert.deepEqual([...states.keys()], ["test-agent:groep-1", "test-agent:groep-2"]);
});

test("Gateway errors are reported as an error instead of a solved ticket", async () => {
  const { dependencies } = fixture();
  dependencies.gateway = { async call() { throw new Error("Gateway tool taskboard___get_ticket is missing."); } };
  const result = await invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies);
  assert.match(String((result as { error?: string }).error), /taskboard___get_ticket is missing/);
  assert.equal("resolution" in result, false);
  delete dependencies.gateway;
  const withoutGateway = await invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies);
  assert.match(String((withoutGateway as { error?: string }).error), /GATEWAY_URL/);
});

test("a success claim without a confirmed resolution is rejected", async () => {
  const { dependencies } = fixture();
  dependencies.model = new TestModel(() => "Het ticket is opgelost.");
  await assert.rejects(invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies), /did not resolve.*through Gateway/);
});

test("a ticket must be read before it is resolved", async () => {
  const { dependencies, calls } = fixture();
  dependencies.model = new TestModel(() => ({ name: "resolve_ticket", input: { ticketId: 1, resolution: "compatible-fix" } }));
  await assert.rejects(invokeAgent({ prompt: "ticket 1", actorId: "groep-1" }, dependencies), /Read the requested ticket/);
  assert.equal(calls.length, 0);
});

test("Bedrock errors are propagated instead of scripted fallback replies", async () => {
  await assert.rejects(invokeAgent({ prompt: "Hallo", actorId: "groep-1" }, {
    stackName: "test-agent", model: new TestModel(() => { throw new Error("Bedrock AccessDenied"); }),
  }), /Bedrock AccessDenied/);
  await assert.rejects(invokeAgent({ prompt: "Hallo", actorId: "groep-1" }, { stackName: "test-agent" }), /model is not configured/);
});

test("input supports Dutch and English ticket numbers and rejects invalid values", () => {
  for (const prompt of ["ticket nummer 1", "ticket #1", "ticket number 1", "issue 1"]) {
    assert.equal(parseInput({ prompt, actorId: "groep-1" }).id, 1);
  }
  assert.equal(parseInput({ prompt: "fix", ticketId: 2, actorId: "groep-1" }).id, 2);
  // Clippy himself explains that an unknown ticket does not exist.
  assert.equal(parseInput({ prompt: "Los ticket nummer 9 op", actorId: "groep-1" }).id, undefined);
  for (const value of [null, {}, { prompt: "x", actorId: "../x" }, { prompt: "", actorId: "x" },
    { prompt: "x", actorId: "x", ticketId: 4 }, { prompt: "x", actorId: "x", ticketId: "1" }]) {
    assert.throws(() => parseInput(value));
  }
});

test("Runtime implements /ping and /invocations and reports malformed input", async () => {
  const { dependencies } = fixture();
  const server = createAgentServer(dependencies);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}`;
  try {
    const ping = await fetch(`${url}/ping`);
    assert.equal(ping.status, 200);
    assert.deepEqual(await ping.json(), { status: "Healthy" });
    const greeting = await fetch(`${url}/invocations`, { method: "POST", body: JSON.stringify({ prompt: "Hallo", actorId: "groep-1" }) });
    assert.deepEqual(await greeting.json(), { message: greetingReply });
    assert.equal((await fetch(`${url}/unknown`)).status, 404);
    for (const body of ["{bad-json", JSON.stringify({ prompt: "x" }), "x".repeat(16_385)]) {
      const invalid = await fetch(`${url}/invocations`, { method: "POST", body });
      assert.equal(invalid.status, 400);
      assert.ok((await invalid.json()).error);
    }
    dependencies.model = new TestModel(() => { throw new Error("AccessDeniedException"); });
    const failed = await fetch(`${url}/invocations`, { method: "POST", body: JSON.stringify({ prompt: "Hallo", actorId: "groep-1" }) });
    assert.equal(failed.status, 500);
    assert.match((await failed.json()).error, /CloudWatch logs/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("bundled deployment artifact runs as a standalone Node HTTP server", { timeout: 10_000 }, async () => {
  const child = spawn(process.execPath, ["-e", `
    const { createAgentServer } = require('./build/agent/server.js');
    const { TestModel } = require('./dist/services/agent/test/test-model.js');
    const server = createAgentServer({ stackName: 'test-agent', model: new TestModel() });
    server.listen(0, '127.0.0.1', () => console.log(server.address().port));
  `], { stdio: ["ignore", "pipe", "pipe"] });
  try {
    const port = await new Promise<number>((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", code => reject(new Error(`Bundle exited before readiness: ${code}`)));
      child.stdout.once("data", data => resolve(Number(String(data).trim())));
    });
    const response = await fetch(`http://127.0.0.1:${port}/ping`);
    assert.equal(response.status, 200);
    const invocation = await fetch(`http://127.0.0.1:${port}/invocations`, {
      method: "POST", body: JSON.stringify({ prompt: "Hallo", actorId: "groep-1" }),
    });
    assert.deepEqual(await invocation.json(), { message: greetingReply });
  } finally {
    child.kill();
    await once(child, "exit");
  }
});