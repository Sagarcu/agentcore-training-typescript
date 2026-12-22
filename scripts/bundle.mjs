import { build } from "esbuild";

// Clippy: the code that AgentCore Runtime runs.
await build({
  entryPoints: ["services/agent/src/server.ts"],
  // OpenTelemetry must be one shared instance, so the traces of Strands reach ADOT (see package-observability.mjs).
  external: ["@opentelemetry/api"],
  outfile: "build/agent/server.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
});