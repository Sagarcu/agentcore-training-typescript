import { existsSync } from "node:fs";

// cdk.json holds your own settings and is not in git, so it stays the same on every assignment branch.
if (!existsSync("cdk.json")) {
  console.error("cdk.json not found. Copy the template once and set your stackName in it:\n  cp cdk.template.json cdk.json");
  process.exit(1);
}
