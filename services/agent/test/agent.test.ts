import { strict as assert } from "node:assert";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { greetingReply } from "../../../shared/contracts.js";
import { invokeAgent, parseInput } from "../src/agent.js";
import { createAgentServer } from "../src/server.js";
import { TestModel } from "./test-model.js";

test("a greeting runs the real Strands loop and returns the model reply", async () => {
  const model = new TestModel();
  assert.deepEqual(await invokeAgent({ prompt: "Hallo Clippy" }, { model }), { message: greetingReply });
  assert.equal(model.calls.length, 1);
  assert.match(String(model.calls[0]?.options?.systemPrompt), new RegExp(greetingReply));
});

test("Bedrock errors are propagated instead of scripted fallback replies", async () => {
  await assert.rejects(invokeAgent({ prompt: "Hallo" }, {
    model: new TestModel(() => { throw new Error("Bedrock AccessDenied"); }),
  }), /Bedrock AccessDenied/);
  await assert.rejects(invokeAgent({ prompt: "Hallo" }, {}), /model is not configured/);
});

test("input must contain a prompt", () => {
  assert.deepEqual(parseInput({ prompt: "Hallo" }), { prompt: "Hallo" });
  for (const value of [null, {}, [], { prompt: "" }, { prompt: "   " }, { prompt: "x".repeat(4001) }]) {
    assert.throws(() => parseInput(value));
  }
});

test("Runtime implements /ping and /invocations and reports malformed input", async () => {
  const server = createAgentServer({ model: new TestModel() });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}`;
  try {
    const ping = await fetch(`${url}/ping`);
    assert.equal(ping.status, 200);
    assert.deepEqual(await ping.json(), { status: "Healthy" });
    const greeting = await fetch(`${url}/invocations`, { method: "POST", body: JSON.stringify({ prompt: "Hallo" }) });
    assert.deepEqual(await greeting.json(), { message: greetingReply });
    assert.equal((await fetch(`${url}/unknown`)).status, 404);
    for (const body of ["{bad-json", JSON.stringify({}), "x".repeat(16_385)]) {
      const invalid = await fetch(`${url}/invocations`, { method: "POST", body });
      assert.equal(invalid.status, 400);
      assert.ok((await invalid.json()).error);
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("Runtime returns 500 when the model fails", async () => {
  const server = createAgentServer({ model: new TestModel(() => { throw new Error("AccessDeniedException"); }) });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/invocations`, {
      method: "POST", body: JSON.stringify({ prompt: "Hallo" }),
    });
    assert.equal(response.status, 500);
    assert.match((await response.json()).error, /CloudWatch logs/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("bundled deployment artifact runs as a standalone Node HTTP server", { timeout: 10_000 }, async () => {
  const child = spawn(process.execPath, ["-e", `
    const { createAgentServer } = require('./build/agent/server.js');
    const { TestModel } = require('./dist/services/agent/test/test-model.js');
    const server = createAgentServer({ model: new TestModel() });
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
      method: "POST", body: JSON.stringify({ prompt: "Hallo" }),
    });
    assert.deepEqual(await invocation.json(), { message: greetingReply });
  } finally {
    child.kill();
    await once(child, "exit");
  }
});
