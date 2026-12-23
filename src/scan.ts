import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Context } from "./types.js";

// Only used inside app and pages, where every other folder name, such as "dist" or "coverage", is a valid route.
const SKIP = new Set(["node_modules", ".git", ".next", ".turbo", ".vercel"]);

function walk(abs: string, rel = ""): string[] {
  const out: string[] = [];
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(join(abs, e.name), r));
    else if (e.isFile()) out.push(r);
  }
  return out.sort();
}

const isDir = (p: string): boolean => existsSync(p) && statSync(p).isDirectory();

function detectNextMajor(root: string): number | null {
  const installed = join(root, "node_modules", "next", "package.json");
  try {
    if (existsSync(installed)) {
      const v = (JSON.parse(readFileSync(installed, "utf8")) as { version?: string }).version;
      const m = v && /^(\d+)\./.exec(v);
      if (m) return Number(m[1]);
    }
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const range = pkg.dependencies?.next ?? pkg.devDependencies?.next;
    const m = range && /(\d+)/.exec(range);
    if (m) return Number(m[1]);
  } catch {
    /* no package.json or unreadable */
  }
  return null;
}

export function buildContext(root: string, dirOverride?: string): Context {
  const candidates = dirOverride ? [dirOverride] : ["app", "src/app"];
  const appDir = candidates.find((c) => isDir(join(root, c))) ?? null;
  const pagesDir = ["pages", "src/pages"].find((c) => isDir(join(root, c))) ?? null;
  const topFiles = [".", "src"].flatMap((d) => {
    const abs = join(root, d);
    return isDir(abs)
      ? readdirSync(abs, { withFileTypes: true })
          .filter((e) => e.isFile())
          .map((e) => (d === "." ? e.name : `${d}/${e.name}`))
      : [];
  });
  return {
    root,
    appDir,
    pagesDir,
    appFiles: appDir ? walk(join(root, appDir)) : [],
    pagesFiles: pagesDir ? walk(join(root, pagesDir)) : [],
    topFiles,
    nextMajor: detectNextMajor(root),
    read: (p) => {
      try {
        return readFileSync(join(root, p), "utf8");
      } catch {
        return "";
      }
    },
  };
}
