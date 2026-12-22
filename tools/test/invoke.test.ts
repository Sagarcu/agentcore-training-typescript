import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArguments, readDeployment, createInvocationClient } from "../invoke.js";

test("named profiles work before or after the prompt; group and session are optional", () => {
  for (const args of [["Hallo", "--profile", "training"], ["--profile", "training", "Hallo"]]) {
    assert.deepEqual(parseArguments(args), { mode: "invoke", prompt: "Hallo", actor: "groep-1", sessionId: undefined, profile: "training" });
  }
  const sessionId = randomUUID();
  assert.deepEqual(parseArguments(["ticket 1", "groep-2", sessionId]), { mode: "invoke", prompt: "ticket 1", actor: "groep-2", sessionId });
});

test("missing or duplicate profile options fail explicitly", () => {
  for (const value of [[], [""], ["   "], ["--help"]]) {
    assert.throws(() => parseArguments(["Hallo", "--profile", ...value]), /requires an AWS profile name/);
  }
  assert.throws(() => parseArguments(["Hallo", "--profile", "first", "--profile", "second"]), /only once/);
});

test("invocation client resolves the selected profile instead of the default profile", async () => {
  const directory = mkdtempSync(join(tmpdir(), "clippy-profile-test-"));
  const credentialsFile = join(directory, "credentials");
  const configFile = join(directory, "config");
  writeFileSync(credentialsFile, "[default]\naws_access_key_id = FAKEDEFAULT\naws_secret_access_key = fake-default\n[training]\naws_access_key_id = FAKETRAINING\naws_secret_access_key = fake-training\n");
  writeFileSync(configFile, "");
  const previousCredentials = process.env.AWS_SHARED_CREDENTIALS_FILE;
  const previousConfig = process.env.AWS_CONFIG_FILE;
  process.env.AWS_SHARED_CREDENTIALS_FILE = credentialsFile;
  process.env.AWS_CONFIG_FILE = configFile;
  const client = createInvocationClient("eu-west-1", "training");
  try {
    assert.equal((await client.config.credentials()).accessKeyId, "FAKETRAINING");
    assert.equal(await client.config.region(), "eu-west-1");
  } finally {
    client.destroy();
    if (previousCredentials === undefined) delete process.env.AWS_SHARED_CREDENTIALS_FILE;
    else process.env.AWS_SHARED_CREDENTIALS_FILE = previousCredentials;
    if (previousConfig === undefined) delete process.env.AWS_CONFIG_FILE;
    else process.env.AWS_CONFIG_FILE = previousConfig;
    rmSync(directory, { recursive: true });
  }
});

test("help works without deployment outputs or AWS credentials", () => {
  for (const args of [[], ["--help"], ["-h"]]) {
    assert.deepEqual(parseArguments(args), { mode: "help" });
    const result = spawnSync(process.execPath, [join("dist", "tools", "invoke.js"), ...args], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Talk to Clippy Ultra/);
  }
});

test("invalid command arguments fail early with useful messages", () => {
  assert.throws(() => parseArguments([""]), /prompt must contain/);
  assert.throws(() => parseArguments(["   "]), /prompt must contain/);
  assert.throws(() => parseArguments(["--unknown"]), /Unknown option.*--help/);
  assert.throws(() => parseArguments(["Hallo", "../group"]), /actorId/);
  assert.throws(() => parseArguments(["Hallo", "groep-1", "short"]), /runtimeSessionId/);
  assert.throws(() => parseArguments(["Hallo", "groep-1", randomUUID(), "extra"]), /Usage/);
});

test("deployment outputs are selected and validated before an AWS invocation", () => {
  const agent = { RuntimeArn: "arn:aws:bedrock-agentcore:eu-west-1:123456789012:runtime/clippy-123", Region: "eu-west-1" };
  assert.deepEqual(readDeployment({ agent }), { runtimeArn: agent.RuntimeArn, region: "eu-west-1" });
  assert.throws(() => readDeployment(null), /Invalid CDK outputs/);
  assert.throws(() => readDeployment({}), /Run npm run deploy first/);
  assert.throws(() => readDeployment({ first: agent, second: agent }), /Expected one agent/);
  assert.throws(() => readDeployment({ agent: { RuntimeArn: agent.RuntimeArn } }), /Run npm run deploy again/);
});
