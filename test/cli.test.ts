import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { LAYOUT, PAGE, project } from "./helpers.js";

const CLI = join(process.cwd(), "dist/cli.js");
const run = (args: string[]) => spawnSync("node", [CLI, ...args], { encoding: "utf8" });

beforeAll(() => {
  execFileSync("npx", ["tsup"], { stdio: "ignore" });
});

const git = (root: string, ...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: root, stdio: "ignore" });

describe("cli", () => {
  it("prints help and version", () => {
    expect(run(["--help"]).stdout).toContain("Usage:");
    expect(run(["--version"]).stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
    expect(run(["--rules"]).stdout).toContain("root-layout-missing");
  });
  it("exit 0 on healthy project, 1 on errors, 2 when no app dir", () => {
    expect(run([project({ "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE })]).status).toBe(0);
    expect(run([project({ "app/page.tsx": PAGE })]).status).toBe(1);
    expect(run([project({ "pages/index.tsx": PAGE })]).status).toBe(2);
  });
  it("--fail-on warning and never", () => {
    const root = project({ "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE, "middleware.ts": "export function middleware(){}" });
    expect(run([root]).status).toBe(0);
    expect(run([root, "--fail-on", "warning"]).status).toBe(1);
    const bad = project({ "app/page.tsx": PAGE });
    expect(run([bad, "--fail-on", "never"]).status).toBe(0);
    expect(run([bad, "--fail-on", "bogus"]).status).toBe(2);
  });
  it("--json is valid and complete", () => {
    const out = JSON.parse(run([project({ "app/page.tsx": PAGE }), "--json"]).stdout);
    expect(out.summary.errors).toBe(1);
    expect(out.findings[0]).toMatchObject({ rule: "root-layout-missing", docs: expect.stringContaining("nextjs.org") });
  });
  it("rejects unknown --ignore rule", () => {
    expect(run([project({ "app/page.tsx": PAGE }), "--ignore", "nope"]).status).toBe(2);
  });
  it("--plan writes PLAN.md", () => {
    const root = project({ "app/page.tsx": PAGE });
    run([root, "--plan"]);
    expect(readFileSync(join(root, "PLAN.md"), "utf8")).toContain("root-layout-missing");
  });
  it("--fix refuses outside a clean git repo, works on a clean one, supports --dry-run", () => {
    const files = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE, "app/about/Page.tsx": PAGE, "middleware.ts": "import x from 'y'\nexport async function middleware(r){ return x(r) }\n" };
    const root = project(files);
    expect(run([root, "--fix"]).status).toBe(2); // not a git repo
    git(root, "init", "-q");
    git(root, "add", "-A");
    git(root, "commit", "-qm", "init");
    const dry = run([root, "--fix", "--dry-run"]);
    expect(dry.stdout).toContain("Would apply 2");
    expect(existsSync(join(root, "middleware.ts"))).toBe(true);
    const r = run([root, "--fix"]);
    expect(r.status).toBe(0); // nothing left to report after the fixes
    expect(existsSync(join(root, "proxy.ts"))).toBe(true);
    expect(existsSync(join(root, "middleware.ts"))).toBe(false);
    expect(readFileSync(join(root, "proxy.ts"), "utf8")).toContain("export async function proxy(");
    expect(existsSync(join(root, "app/about/page.tsx"))).toBe(true);
    // dirty now
    expect(run([root, "--fix"]).status).toBe(2);
  });
});
