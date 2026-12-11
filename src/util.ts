export const SRC_EXT = /\.(?:js|jsx|ts|tsx|mjs|cjs)$/;

export function split(file: string): { dir: string; base: string; name: string; ext: string } {
  const i = file.lastIndexOf("/");
  const dir = i === -1 ? "" : file.slice(0, i);
  const base = i === -1 ? file : file.slice(i + 1);
  const j = base.lastIndexOf(".");
  return { dir, base, name: j === -1 ? base : base.slice(0, j), ext: j === -1 ? "" : base.slice(j) };
}

const USE_CLIENT = /^(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*(?:\n|$))*(['"])use client\1/;
export const hasUseClient = (src: string): boolean => USE_CLIENT.test(src);

export const hasDefaultExport = (src: string): boolean =>
  /\bexport\s+default\b/.test(src) || /\bexport\s*\{[^}]*\bdefault\b[^}]*\}/.test(src);

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;

export function exportsHttpMethod(src: string): boolean {
  const m = HTTP_METHODS.join("|");
  return (
    new RegExp(`\\bexport\\s+(?:async\\s+)?(?:function|const|let|var)\\s+(?:${m})\\b`).test(src) ||
    new RegExp(`\\bexport\\s*\\{[^}]*\\b(?:${m})\\b[^}]*\\}`).test(src) ||
    new RegExp(`\\bexport\\s+(?:const|let|var)\\s*\\{[^}]*\\b(?:${m})\\b[^}]*\\}`).test(src) ||
    new RegExp(`\\bexport\\s*\\*\\s*from\\b`).test(src)
  );
}

export type SegKind = "static" | "group" | "slot" | "private" | "intercept" | "dynamic" | "catchall" | "optional" | "invalid";

export function classify(seg: string): { kind: SegKind; param?: string } {
  if (seg.startsWith("_")) return { kind: "private" };
  if (seg.startsWith("@")) return { kind: "slot" };
  if (/^\((?:\.|\.\.|\.\.\.|\.\.\.\.)\)/.test(seg)) return { kind: "intercept" };
  if (/^\([^()]+\)$/.test(seg)) return { kind: "group" };
  let m = /^\[\[\.\.\.([^\[\]./]+)\]\]$/.exec(seg);
  if (m) return { kind: "optional", param: m[1] };
  m = /^\[\.\.\.([^\[\]./]+)\]$/.exec(seg);
  if (m) return { kind: "catchall", param: m[1] };
  m = /^\[([^\[\].]+)\]$/.exec(seg);
  if (m) return { kind: "dynamic", param: m[1] };
  if (/[\[\]]/.test(seg)) return { kind: "invalid" };
  return { kind: "static" };
}
