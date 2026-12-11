import { defineConfig } from "tsup";
import { readFileSync } from "node:fs";
const { version } = JSON.parse(readFileSync("./package.json", "utf8")) as { version: string };
export default defineConfig([
  { entry: ["src/index.ts"], format: ["esm", "cjs"], dts: true, clean: true, sourcemap: false, target: "node18", define: { __VERSION__: JSON.stringify(version) } },
  { entry: ["src/cli.ts"], format: ["esm"], target: "node18", banner: { js: "#!/usr/bin/env node" }, define: { __VERSION__: JSON.stringify(version) } },
]);
