import type { Context } from "./types.js";

const EXTENSIONS = ["", ".tsx", ".jsx", ".ts", ".js", "/index.tsx", "/index.jsx", "/index.ts", "/index.js"];

function normalize(path: string): string | null {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") out.push(part);
    else if (out.pop() === undefined) return null;
  }
  return out.join("/");
}

/** The project file an import points to, or null when it cannot be known (a package, or an alias other than @/ and ~/). */
function resolveImport(ctx: Context, from: string, specifier: string): string | null {
  const alias = /^[@~]\/(.+)$/.exec(specifier);
  const bases = specifier.startsWith(".") ? [`${from.slice(0, from.lastIndexOf("/") + 1)}${specifier}`] : alias ? [alias[1]!, `src/${alias[1]}`] : [];
  for (const base of bases) {
    const path = normalize(base);
    if (path === null) continue;
    // TypeScript lets an import end in .js when the file is .ts or .tsx
    for (const p of [path, path.replace(/\.jsx?$/, "")]) {
      const hit = EXTENSIONS.map((e) => p + e).find((f) => /\.[jt]sx?$/.test(f) && ctx.read(f) !== "");
      if (hit) return hit;
    }
  }
  return null;
}

/** Local names that an import clause such as `A, { B, C as D }` or `* as E` creates. */
function importedNames(clause: string): string[] {
  const names = [...clause.matchAll(/\{([^}]*)\}/g)].flatMap((m) => m[1]!.split(","));
  const rest = clause.replace(/\{[^}]*\}/g, "").split(",");
  return [...names, ...rest].map((n) => n.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop()!.trim()).filter((n) => /^[\w$]+$/.test(n));
}

/**
 * Whether a file renders an HTML tag, directly or through the components it uses.
 * "unknown" means that it renders a component whose source cannot be found, so nothing can be said.
 */
export function rendersTag(ctx: Context, file: string, tag: string, seen: Set<string> = new Set()): "yes" | "no" | "unknown" {
  if (seen.has(file)) return "no";
  seen.add(file);
  const src = ctx.read(file).replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/[^\n]*/g, "$1");
  if (new RegExp(`<${tag}[\\s>]|\\bcreateElement\\(\\s*["'\`]${tag}["'\`]`).test(src)) return "yes";

  const followed: string[] = [];
  for (const m of src.matchAll(/\bimport\s+([^"';]+?)\s+from\s*["']([^"']+)["']/g)) {
    if (/^type\s/.test(m[1]!)) continue;
    if (importedNames(m[1]!).some((n) => /^[A-Z]/.test(n) && new RegExp(`<${n}[\\s>/.]`).test(src))) followed.push(m[2]!);
  }
  for (const m of src.matchAll(/\bexport\s+(?!type\b)(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*["']([^"']+)["']/g)) followed.push(m[1]!);

  let unknown = false;
  for (const specifier of followed) {
    const target = resolveImport(ctx, file, specifier);
    const state = target === null ? "unknown" : rendersTag(ctx, target, tag, seen);
    if (state === "yes") return "yes";
    if (state === "unknown") unknown = true;
  }
  return unknown ? "unknown" : "no";
}
