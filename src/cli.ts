import { writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { runDoctor } from "./doctor.js";
import { applyFixes, isGitClean } from "./fix.js";
import { formatGithub, formatPlan, formatText, makeStyle } from "./format.js";
import { RULE_IDS } from "./rules/index.js";

declare const __VERSION__: string;

const HELP = `next-structure-doctor ${__VERSION__}
Checks a Next.js App Router project's structure against the official docs.

Usage: next-structure-doctor [project-dir] [options]

  --json              print machine-readable JSON (for CI and AI agents)
  --github            print GitHub Actions annotations (shown on the pull request)
  --plan              also write PLAN.md with a step-by-step fix plan
  --plan-file <path>  where to write the plan (default: PLAN.md in the project)
  --fix               apply the safe automatic fixes (renames only)
  --dry-run           with --fix: show what would change, change nothing
  --force             with --fix: allow running on a dirty git tree
  --app-dir <dir>     app directory relative to the project (default: app or src/app)
  --ignore <rule>     skip a rule, repeatable
  --fail-on <level>   exit 1 on "error" (default), "warning" or "never"
  --rules             list rule ids
  --no-color          disable colors
  -v, --version       print version
  -h, --help          show this help

Exit codes: 0 ok, 1 findings at or above --fail-on, 2 usage or setup problem.
`;

function main(): number {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        json: { type: "boolean" },
        github: { type: "boolean" },
        plan: { type: "boolean" },
        "plan-file": { type: "string" },
        fix: { type: "boolean" },
        "dry-run": { type: "boolean" },
        force: { type: "boolean" },
        "app-dir": { type: "string" },
        ignore: { type: "string", multiple: true },
        "fail-on": { type: "string" },
        rules: { type: "boolean" },
        "no-color": { type: "boolean" },
        version: { type: "boolean", short: "v" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n\n${HELP}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help) return process.stdout.write(HELP), 0;
  if (values.version) return process.stdout.write(__VERSION__ + "\n"), 0;
  if (values.rules) return process.stdout.write(RULE_IDS.join("\n") + "\n"), 0;

  const failOn = values["fail-on"] ?? "error";
  if (!["error", "warning", "never"].includes(failOn)) {
    process.stderr.write(`--fail-on must be error, warning or never\n`);
    return 2;
  }
  const unknown = (values.ignore ?? []).filter((r) => !(RULE_IDS as readonly string[]).includes(r));
  if (unknown.length) {
    process.stderr.write(`Unknown rule id(s): ${unknown.join(", ")}. Run with --rules to list them.\n`);
    return 2;
  }

  if (values.json && values.github) {
    process.stderr.write("Use either --json or --github, not both\n");
    return 2;
  }

  const root = resolve(positionals[0] ?? process.cwd());
  const color = !values["no-color"] && !process.env.NO_COLOR && !!process.stdout.isTTY && !values.json;
  let result = runDoctor(root, { ignore: values.ignore, appDir: values["app-dir"] });
  if (!result.appDir) {
    process.stderr.write(`No app directory found in ${root} (looked for app and src/app). Is this a Next.js App Router project?\n`);
    return 2;
  }

  let fixOut;
  if (values.fix) {
    const clean = isGitClean(root);
    if (!values["dry-run"] && !values.force && clean !== true) {
      process.stderr.write(clean === false ? "Refusing to --fix: the git working tree has uncommitted changes. Commit or stash them, or pass --force.\n" : "Refusing to --fix: this is not a git repository, so changes could not be undone. Pass --force to continue.\n");
      return 2;
    }
    fixOut = applyFixes(result, !!values["dry-run"]);
    if (!values["dry-run"] && fixOut.applied.length) result = runDoctor(root, { ignore: values.ignore, appDir: values["app-dir"] });
  }

  if (values.plan) writeFileSync(values["plan-file"] ? resolve(values["plan-file"]) : join(root, "PLAN.md"), formatPlan(result));

  if (values.json) process.stdout.write(JSON.stringify({ ...result, ...(fixOut ? { fix: fixOut } : {}) }, null, 2) + "\n");
  else if (values.github) {
    // annotations need paths from the repository root, which differs from the project in a monorepo
    const path = relative(process.env.GITHUB_WORKSPACE ?? process.cwd(), root).split(sep).join("/");
    process.stdout.write(formatGithub(result, path && !path.startsWith("..") ? `${path}/` : ""));
  } else {
    const st = makeStyle(color);
    process.stdout.write(formatText(result, st));
    if (fixOut) {
      process.stdout.write(`\n${values["dry-run"] ? "Would apply" : "Applied"} ${fixOut.applied.length} fix(es):\n`);
      for (const a of fixOut.applied) process.stdout.write(`  ${a}\n`);
      for (const s of fixOut.skipped) process.stdout.write(`  skipped ${s.what}: ${s.reason}\n`);
    }
    if (values.plan) process.stdout.write(`\nPlan written to ${values["plan-file"] ?? "PLAN.md"}\n`);
  }

  if (failOn === "never") return 0;
  if (result.summary.errors > 0) return 1;
  return failOn === "warning" && result.summary.warnings > 0 ? 1 : 0;
}

process.exitCode = main();
