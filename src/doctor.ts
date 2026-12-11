import { resolve } from "node:path";
import { RULES } from "./rules/index.js";
import { buildContext } from "./scan.js";
import type { DoctorOptions, DoctorResult, Finding } from "./types.js";

export function runDoctor(rootInput: string, opts: DoctorOptions & { appDir?: string } = {}): DoctorResult {
  const root = resolve(rootInput);
  const ctx = buildContext(root, opts.appDir);
  const ignore = new Set(opts.ignore ?? []);
  const seen = new Set<string>();
  const findings: Finding[] = [];
  for (const rule of RULES) {
    for (const f of rule(ctx)) {
      const key = `${f.rule}|${f.file}|${f.message}`;
      if (ignore.has(f.rule) || seen.has(key)) continue;
      seen.add(key);
      findings.push(f);
    }
  }
  findings.sort((a, b) => (a.severity === b.severity ? a.file.localeCompare(b.file) : a.severity === "error" ? -1 : 1));
  return {
    root,
    appDir: ctx.appDir,
    nextMajor: ctx.nextMajor,
    findings,
    summary: { errors: findings.filter((f) => f.severity === "error").length, warnings: findings.filter((f) => f.severity === "warning").length },
  };
}
