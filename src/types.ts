export type Severity = "error" | "warning";

export interface Finding {
  rule: string;
  severity: Severity;
  message: string;
  /** path relative to the project root, posix style */
  file: string;
  /** what to do about it */
  fix: string;
  docs: string;
  /** set when `--fix` can apply the change automatically */
  autofix?: Autofix;
}

export type Autofix =
  | { kind: "rename"; from: string; to: string; rewriteExport?: { from: string; to: string } };

export interface Context {
  root: string;
  /** project-relative path of the app directory, e.g. "app" or "src/app"; null if none */
  appDir: string | null;
  pagesDir: string | null;
  /** files inside appDir, relative to appDir, posix */
  appFiles: string[];
  /** files inside pagesDir, relative to pagesDir, posix */
  pagesFiles: string[];
  /** top-level files in root and src (not recursive) */
  topFiles: string[];
  nextMajor: number | null;
  read(projectRelPath: string): string;
}

export type Rule = (ctx: Context) => Finding[];

export interface DoctorResult {
  root: string;
  appDir: string | null;
  nextMajor: number | null;
  findings: Finding[];
  summary: { errors: number; warnings: number };
}

export interface DoctorOptions {
  ignore?: string[];
}
