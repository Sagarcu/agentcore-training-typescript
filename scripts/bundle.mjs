import { build } from "esbuild";

const options = { bundle: true, platform: "node", target: "node22", format: "cjs" };

await Promise.all([
  // Clippy: the code that AgentCore Runtime runs.
  build({ ...options, entryPoints: ["services/agent/src/server.ts"], outfile: "build/agent/server.js" }),
  // The shared taskboard Lambda (deployed by the instructor).
  build({ ...options, entryPoints: ["services/taskboard/src/handler.ts"], outfile: "build/taskboard/index.js" }),
]);