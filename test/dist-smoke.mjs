// Runs against the built package with plain Node, so it also covers Node versions the test runner does not support.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = mkdtempSync(join(tmpdir(), "nsd-smoke-"));
mkdirSync(join(root, "app"));
writeFileSync(join(root, "app", "page.tsx"), "export default function Page() { return null }");

for (const [format, lib] of Object.entries({ esm: await import("next-structure-doctor"), cjs: require("next-structure-doctor") })) {
  test(`${format}: finds the missing root layout`, () => {
    assert.deepEqual(lib.runDoctor(root).findings.map((f) => f.rule), ["root-layout-missing"]);
  });
}

test("cli: exits 1 and prints the finding", () => {
  const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  const out = spawnSync(process.execPath, [cli, root, "--json"], { encoding: "utf8" });
  assert.equal(out.status, 1);
  assert.equal(JSON.parse(out.stdout).summary.errors, 1);
});
