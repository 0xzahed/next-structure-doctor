export { runDoctor } from "./doctor.js";
export { formatGithub, formatPlan, formatText, makeStyle } from "./format.js";
export { applyFixes, isGitClean } from "./fix.js";
export { RULE_IDS } from "./rules/index.js";
export type { Autofix, DoctorOptions, DoctorResult, Finding, Severity } from "./types.js";
