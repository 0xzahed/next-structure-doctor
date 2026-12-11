import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const LAYOUT = `export default function L({children}){ return <html lang="en"><body>{children}</body></html> }`;
export const PAGE = `export default function P(){ return <div/> }`;

export function project(files: Record<string, string>, pkg: object = { dependencies: { next: "16.0.0" } }): string {
  const root = mkdtempSync(join(tmpdir(), "nsd-"));
  const all: Record<string, string> = { "package.json": JSON.stringify(pkg), ...files };
  for (const [p, c] of Object.entries(all)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), c);
  }
  return root;
}
