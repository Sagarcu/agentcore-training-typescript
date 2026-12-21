import { rmSync } from "node:fs";

// Remove stale output, for example after switching to another assignment branch.
for (const directory of ["dist", "build"]) rmSync(directory, { recursive: true, force: true });
