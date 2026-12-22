import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

// AgentCore Runtime starts Clippy with `opentelemetry-instrument`, which needs the AWS Distro for OpenTelemetry
// (ADOT) in node_modules next to server.js. Install the same versions as this project into build/agent.
const version = name => JSON.parse(readFileSync(`node_modules/${name}/package.json`, "utf8")).version;
const dependencies = Object.fromEntries(
  ["@aws/aws-distro-opentelemetry-node-autoinstrumentation", "@opentelemetry/api"].map(name => [name, version(name)]),
);
writeFileSync("build/agent/package.json", JSON.stringify({ private: true, dependencies }, null, 2));
execSync("npm install --omit=dev --no-package-lock --no-audit --no-fund", { cwd: "build/agent", stdio: "inherit" });