import { build } from "esbuild";

// The shared taskboard Lambda.
await build({
  entryPoints: ["services/taskboard/src/handler.ts"],
  outfile: "build/taskboard/index.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
});