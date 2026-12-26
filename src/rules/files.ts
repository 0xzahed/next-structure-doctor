import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DOCS } from "../docs.js";
import type { Context, Finding, Rule } from "../types.js";
import { rendersTag } from "../render.js";
import { classify, exportsHttpMethod, hasDefaultExport, hasUseClient, split, SRC_EXT } from "../util.js";

const rel = (ctx: Context, f: string) => `${ctx.appDir}/${f}`;

export const rootLayout: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  const layouts = new Set(ctx.appFiles.filter((f) => SRC_EXT.test(f) && split(f).name === "layout").map((f) => split(f).dir));
  const pageDirs = ctx.appFiles
    .filter((f) => SRC_EXT.test(f) && split(f).name === "page")
    .map((f) => split(f).dir)
    .filter((d) => !d.split("/").some((s) => ["private", "slot", "intercept"].includes(classify(s).kind)));
  if (!pageDirs.length) return [];

  // The root layout of a page is the top-most layout among its ancestors. It may live in a route group or a
  // dynamic segment such as app/[lang]/layout.tsx when there is no app/layout.tsx.
  const topLayoutOf = (dir: string): string | null => {
    const parts = dir ? dir.split("/") : [];
    for (let i = 0; i <= parts.length; i++) {
      const d = parts.slice(0, i).join("/");
      if (layouts.has(d)) return d;
    }
    return null;
  };
  const orphans = pageDirs.filter((d) => topLayoutOf(d) === null);
  if (orphans.length) {
    const sample = orphans.slice(0, 3).map((d) => `${ctx.appDir}/${d ? d + "/" : ""}page`).join(", ");
    findings.push({
      rule: "root-layout-missing",
      severity: "error",
      file: ctx.appDir,
      message: `${orphans.length} page(s) have no layout above them (for example ${sample}), so there is no root layout.`,
      fix: `Create ${ctx.appDir}/layout.tsx that returns <html> and <body> around {children}.`,
      docs: DOCS.layout,
    });
  }
  const roots = new Set(pageDirs.map(topLayoutOf).filter((d): d is string => d !== null));
  const layoutFile = (d: string) => `${ctx.appDir}/${ctx.appFiles.find((f) => split(f).dir === d && split(f).name === "layout" && SRC_EXT.test(f))}`;
  const pageFile = (d: string) => `${ctx.appDir}/${ctx.appFiles.find((f) => split(f).dir === d && split(f).name === "page" && SRC_EXT.test(f))}`;
  for (const d of roots) {
    const file = layoutFile(d);
    // The tag may also come from a component that the layout renders, or from a layout further down, such as app/[locale]/layout.tsx.
    const uncovered = (tag: string): string[] => {
      if (rendersTag(ctx, file, tag) !== "no") return [];
      return pageDirs.filter((page) => {
        if (topLayoutOf(page) !== d) return false;
        const parts = page ? page.split("/") : [];
        const below = parts.map((_, i) => parts.slice(0, i + 1).join("/")).filter((x) => x.length > d.length && layouts.has(x));
        return ![...below.map(layoutFile), pageFile(page)].some((f) => rendersTag(ctx, f, tag) !== "no");
      });
    };
    const html = uncovered("html");
    const body = uncovered("body");
    if (html.length || body.length) {
      const pages = [...new Set([...html, ...body])];
      const all = pages.length === pageDirs.filter((page) => topLayoutOf(page) === d).length;
      findings.push({
        rule: "root-layout-html-body",
        severity: "error",
        file,
        message: `The root layout is missing ${[html.length && "<html>", body.length && "<body>"].filter(Boolean).join(" and ")}${all ? "" : `, and no layout below it adds that for ${pages.length} page(s), for example ${pageFile(pages[0]!)}`}.`,
        fix: "Render <html> and <body> once for every page, normally in the root layout.",
        docs: DOCS.layout,
      });
    }
  }
  return findings;
};

const NEEDS_DEFAULT = new Set(["page", "layout", "loading", "not-found", "template", "default", "error", "global-error"]);

export const defaultExport: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  for (const f of ctx.appFiles) {
    const { dir, name } = split(f);
    if (!SRC_EXT.test(f) || !NEEDS_DEFAULT.has(name)) continue;
    if (dir.split("/").some((s) => classify(s).kind === "private")) continue;
    if (!hasDefaultExport(ctx.read(rel(ctx, f)))) {
      findings.push({
        rule: "missing-default-export",
        severity: "error",
        file: rel(ctx, f),
        message: `${name} files must default-export a React component.`,
        fix: `Add "export default function ${name === "not-found" ? "NotFound" : name[0]!.toUpperCase() + name.slice(1).replace(/-./g, (m) => m[1]!.toUpperCase())}() { ... }".`,
        docs: name === "layout" ? DOCS.layout : name === "not-found" ? DOCS.notFound : name === "error" || name === "global-error" ? DOCS.error : name === "default" ? DOCS.defaultFile : DOCS.page,
      });
    }
  }
  return findings;
};

export const errorClient: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  for (const f of ctx.appFiles) {
    const { name } = split(f);
    if (!SRC_EXT.test(f) || (name !== "error" && name !== "global-error")) continue;
    if (!hasUseClient(ctx.read(rel(ctx, f)))) {
      findings.push({
        rule: "error-needs-use-client",
        severity: "error",
        file: rel(ctx, f),
        message: `${name} files are error boundaries and must be Client Components.`,
        fix: `Add 'use client' as the first line of the file.`,
        docs: DOCS.error,
      });
    }
  }
  return findings;
};

export const globalErrorHtml: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  for (const f of ctx.appFiles) {
    const { dir, name } = split(f);
    if (dir !== "" || name !== "global-error" || !SRC_EXT.test(f)) continue;
    const hasHtml = rendersTag(ctx, rel(ctx, f), "html") !== "no";
    const hasBody = rendersTag(ctx, rel(ctx, f), "body") !== "no";
    if (!hasHtml || !hasBody) {
      findings.push({
        rule: "global-error-html-body",
        severity: "error",
        file: rel(ctx, f),
        message: `global-error replaces the root layout when it renders, so it must define ${[!hasHtml && "<html>", !hasBody && "<body>"].filter(Boolean).join(" and ")} itself.`,
        fix: "Return <html><body>...</body></html> from global-error.",
        docs: DOCS.error,
      });
    }
  }
  return findings;
};

export const slotDefault: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  const have = new Set(ctx.appFiles.filter((f) => SRC_EXT.test(f) && split(f).name === "default").map((f) => split(f).dir));
  const slots = new Set<string>();
  for (const f of ctx.appFiles) {
    const parts = split(f).dir.split("/").filter(Boolean);
    const i = parts.findIndex((s) => classify(s).kind === "slot");
    if (i < 0 || parts.slice(0, i).some((s) => classify(s).kind === "private")) continue;
    slots.add(parts.slice(0, i + 1).join("/"));
  }
  for (const slot of [...slots].sort()) {
    if (have.has(slot)) continue;
    findings.push({
      rule: "parallel-slot-missing-default",
      severity: ctx.nextMajor !== null && ctx.nextMajor >= 16 ? "error" : "warning",
      file: rel(ctx, slot),
      message: `The parallel route slot ${slot.split("/").pop()} has no default file. Next.js 16 fails the build without it, and older versions show a 404 on unmatched navigation.`,
      fix: `Create ${ctx.appDir}/${slot}/default.tsx that returns null or a fallback.`,
      docs: DOCS.defaultFile,
    });
  }
  return findings;
};

export const routeHandlers: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  for (const f of ctx.appFiles) {
    const { name, ext } = split(f);
    if (name !== "route" || !SRC_EXT.test(f)) continue;
    if (ext === ".tsx" || ext === ".jsx") {
      findings.push({
        rule: "route-extension",
        severity: "warning",
        file: rel(ctx, f),
        message: `Route handlers are documented as .js or .ts files, not ${ext}.`,
        fix: `Rename it to route${ext === ".tsx" ? ".ts" : ".js"}. Route handlers return a Response and contain no JSX.`,
        docs: DOCS.route,
      });
    }
    if (!exportsHttpMethod(ctx.read(rel(ctx, f)))) {
      findings.push({
        rule: "route-no-methods",
        severity: "warning",
        file: rel(ctx, f),
        message: "This route file does not export any HTTP method handler (GET, POST, ...).",
        fix: "Export at least one handler, for example: export async function GET() { return Response.json({}) }.",
        docs: DOCS.route,
      });
    }
  }
  return findings;
};

const KNOWN = ["page", "layout", "loading", "error", "global-error", "not-found", "template", "default", "route"];
const MISSPELLINGS: Record<string, string> = {
  notfound: "not-found",
  not_found: "not-found",
  "404": "not-found",
  globalerror: "global-error",
  global_error: "global-error",
  errors: "error",
  pages: "page",
  layouts: "layout",
  loader: "loading",
};

export const specialFileNames: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  for (const f of ctx.appFiles) {
    const { dir, name, ext } = split(f);
    if (!SRC_EXT.test(f)) continue;
    if (dir.split("/").some((s) => classify(s).kind === "private")) continue;
    if (KNOWN.includes(name)) continue;
    const lower = name.toLowerCase();
    const target = KNOWN.includes(lower) ? lower : MISSPELLINGS[lower];
    if (!target) continue;
    // a lone "404" or "pages" file name next to normal files is a likely mistake; only suggest, never autofix names that could be intentional
    const caseOnly = KNOWN.includes(lower);
    const to = `${dir ? dir + "/" : ""}${target}${ext}`;
    const taken = ctx.appFiles.includes(to);
    findings.push({
      rule: "special-file-name",
      severity: "warning",
      file: rel(ctx, f),
      message: `"${split(f).base}" looks like the ${target} file convention but the name does not match, so Next.js ignores it.`,
      fix: `Rename it to ${target}${ext}${taken ? " (a file with that name already exists, merge them first)" : ""}.`,
      docs: DOCS.structure,
      ...(caseOnly && !taken ? { autofix: { kind: "rename" as const, from: rel(ctx, f), to: rel(ctx, to) } } : {}),
    });
  }
  return findings;
};

/** The value of `runtime` in the exported `config` object, or null. Comments are removed first. */
function configRuntime(src: string): string | null {
  const code = src.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/[^\n]*/g, "$1");
  const at = /\bexport\s+const\s+config\b/.exec(code);
  const m = at && /\bruntime\s*:\s*(['"`])([\w-]+)\1/.exec(code.slice(at.index));
  return m ? m[2]! : null;
}

export const proxyRename: Rule = (ctx) => {
  const findings: Finding[] = [];
  const mw = ctx.topFiles.filter((f) => /^(?:src\/)?middleware\.(?:js|ts|mjs)$/.test(f));
  const px = ctx.topFiles.filter((f) => /^(?:src\/)?proxy\.(?:js|ts|mjs)$/.test(f));
  if (ctx.nextMajor !== null && ctx.nextMajor < 16) return [];
  for (const f of px) {
    if (configRuntime(ctx.read(f)) === null) continue;
    findings.push({
      rule: "proxy-runtime-config",
      severity: "error",
      file: f,
      message: "proxy always runs on the Node.js runtime. Setting runtime in its config throws an error.",
      fix: `Remove runtime from the config in ${f}. If you need the Edge runtime, keep the file as middleware instead.`,
      docs: DOCS.proxy,
    });
  }
  for (const f of mw) {
    if (px.length) {
      findings.push({
        rule: "middleware-and-proxy",
        severity: "error",
        file: f,
        message: `Both ${f} and ${px[0]} exist. Next.js 16 does not allow both.`,
        fix: `Move the logic into ${px[0]} and delete ${f}.`,
        docs: DOCS.proxy,
      });
      continue;
    }
    const ext = f.slice(f.lastIndexOf("."));
    const to = f.replace(/middleware\.[^.]+$/, `proxy${ext}`);
    const src = ctx.read(f);
    const runtime = configRuntime(src);
    // proxy does not support the Edge runtime, so the docs say to keep middleware in that case
    if (runtime === "edge" || runtime === "experimental-edge") continue;
    const named = /\bexport\s+(?:async\s+)?(?:function|const)\s+middleware\b/.test(src);
    const other = /\bexport\s*\{[^}]*\bmiddleware\b/.test(src);
    findings.push({
      rule: "middleware-renamed-to-proxy",
      severity: "warning",
      file: f,
      message: "The middleware file convention is deprecated and renamed to proxy.",
      fix: `Rename ${f} to ${to}${named ? " and rename the exported function to proxy" : other ? ' and export it as "proxy"' : ""}${runtime ? ", then remove runtime from its config, because proxy does not accept that option" : ""}.`,
      docs: DOCS.proxy,
      ...(other || runtime ? {} : { autofix: { kind: "rename" as const, from: f, to, ...(named ? { rewriteExport: { from: "middleware", to: "proxy" } } : {}) } }),
    });
  }
  return findings;
};

export const duplicateAppDirs: Rule = (ctx) => {
  const has = (d: string) => existsSync(join(ctx.root, d)) && readdirSync(join(ctx.root, d)).length > 0;
  if (!(has("app") && has("src/app"))) return [];
  return [
    {
      rule: "two-app-directories",
      severity: "warning",
      file: "src/app",
      message: "Both app and src/app exist. Next.js only uses one of them (the root app directory wins), so the other is dead code.",
      fix: "Merge them into a single app directory and delete the other.",
      docs: DOCS.structure,
    },
  ];
};
