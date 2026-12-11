import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { DoctorResult } from "./types.js";

export interface FixOutcome {
  applied: string[];
  skipped: Array<{ what: string; reason: string }>;
}

export function isGitClean(root: string): boolean | null {
  try {
    return execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() === "";
  } catch {
    return null; // not a git repo or git missing
  }
}

/** Applies safe renames. Caller is responsible for the git-clean check. */
export function applyFixes(r: DoctorResult, dryRun: boolean): FixOutcome {
  const out: FixOutcome = { applied: [], skipped: [] };
  for (const f of r.findings) {
    const a = f.autofix;
    if (!a) continue;
    const from = join(r.root, a.from);
    const to = join(r.root, a.to);
    if (!existsSync(from)) {
      out.skipped.push({ what: a.from, reason: "source no longer exists" });
      continue;
    }
    if (existsSync(to)) {
      out.skipped.push({ what: a.from, reason: `${a.to} already exists` });
      continue;
    }
    if (!dryRun) {
      mkdirSync(dirname(to), { recursive: true });
      renameSync(from, to);
      if (a.rewriteExport) {
        const src = readFileSync(to, "utf8");
        const re = new RegExp(`(\\bexport\\s+(?:async\\s+)?(?:function|const)\\s+)${a.rewriteExport.from}\\b`, "g");
        writeFileSync(to, src.replace(re, `$1${a.rewriteExport.to}`));
      }
    }
    out.applied.push(`${a.from} -> ${a.to}${a.rewriteExport ? ` (export ${a.rewriteExport.from} -> ${a.rewriteExport.to})` : ""}`);
  }
  return out;
}
