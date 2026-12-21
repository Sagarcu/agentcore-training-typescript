import { build } from "esbuild";

await build({
  entryPoints: ["src/runtime/server.ts"],
  outfile: "build/runtime/server.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
});
