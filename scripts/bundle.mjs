import { build } from "esbuild";

await build({
  entryPoints: ["services/agent/src/server.ts"],
  outfile: "build/agent/server.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
});
