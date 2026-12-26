import { DOCS } from "../docs.js";
import type { Context, Finding, Rule } from "../types.js";
import { classify, split, SRC_EXT } from "../util.js";

interface RouteEntry {
  source: "app" | "pages";
  kind: "page" | "route";
  /** project-relative file */
  file: string;
  /** URL key with params normalised */
  key: string;
  /** URL key with param names kept (for the message) */
  display: string;
}

/** Turns an app-relative directory into URL segments; returns null if the route is not a plain public route. */
function appSegments(dir: string): { norm: string[]; named: string[] } | null {
  const norm: string[] = [];
  const named: string[] = [];
  for (const seg of dir.split("/").filter(Boolean)) {
    const c = classify(seg);
    if (c.kind === "private" || c.kind === "slot" || c.kind === "intercept" || c.kind === "invalid") return null;
    if (c.kind === "group") continue;
    named.push(seg);
    norm.push(c.kind === "static" ? seg : c.kind === "dynamic" ? "[]" : c.kind === "catchall" ? "[...]" : "[[...]]");
  }
  return { norm, named };
}

function pagesSegments(file: string): { norm: string[]; named: string[]; isApi: boolean } | null {
  const { dir, name } = split(file);
  if (!SRC_EXT.test(file)) return null;
  if (!dir && /^(?:_app|_document|_error|404|500)$/.test(name)) return null;
  const segs = [...dir.split("/").filter(Boolean), ...(name === "index" ? [] : [name])];
  const norm = segs.map((s) => {
    const c = classify(s);
    return c.kind === "dynamic" ? "[]" : c.kind === "catchall" ? "[...]" : c.kind === "optional" ? "[[...]]" : s;
  });
  return { norm, named: segs, isApi: segs[0] === "api" };
}

export function collectRoutes(ctx: Context): RouteEntry[] {
  const routes: RouteEntry[] = [];
  if (ctx.appDir) {
    for (const f of ctx.appFiles) {
      const { dir, name } = split(f);
      if (!SRC_EXT.test(f) || (name !== "page" && name !== "route")) continue;
      const s = appSegments(dir);
      if (!s) continue;
      routes.push({ source: "app", kind: name, file: `${ctx.appDir}/${f}`, key: "/" + s.norm.join("/"), display: "/" + s.named.join("/") });
    }
  }
  if (ctx.pagesDir) {
    for (const f of ctx.pagesFiles) {
      const s = pagesSegments(f);
      if (!s) continue;
      routes.push({ source: "pages", kind: s.isApi ? "route" : "page", file: `${ctx.pagesDir}/${f}`, key: "/" + s.norm.join("/"), display: "/" + s.named.join("/") });
    }
  }
  return routes;
}

export const routeConflicts: Rule = (ctx) => {
  const findings: Finding[] = [];
  const byKey = new Map<string, RouteEntry[]>();
  for (const r of collectRoutes(ctx)) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
  for (const [, group] of byKey) {
    if (group.length < 2) continue;
    const files = group.map((g) => g.file);
    const display = group[0]!.display || "/";
    const hasPageAndRoute = group.some((g) => g.kind === "page") && group.some((g) => g.kind === "route") && group.every((g) => g.source === "app");
    const mixed = new Set(group.map((g) => g.source)).size > 1;
    const rule = hasPageAndRoute ? "route-page-conflict" : mixed ? "app-pages-conflict" : "duplicate-route";
    const why = hasPageAndRoute
      ? `a page and a route handler both resolve to ${display}`
      : mixed
        ? `the same URL ${display} exists in both the app and pages directories`
        : `${files.length} files resolve to the same URL ${display}`;
    for (const g of group) {
      findings.push({
        rule,
        severity: "error",
        file: g.file,
        message: `${why}: ${files.join(", ")}`,
        fix: hasPageAndRoute
          ? "Move the route handler into a nested folder (for example app/api/...), or delete one of the two files."
          : "Keep one of these files, or give the routes different folder names.",
        docs: DOCS.route,
      });
    }
  }
  return findings;
};

/** Next.js refuses to build when an optional catch-all shares its parent URL, because /s/[[...slug]] already answers /s. */
export const optionalCatchAllConflict: Rule = (ctx) => {
  const findings: Finding[] = [];
  const routes = collectRoutes(ctx);
  for (const optional of routes) {
    if (!optional.key.endsWith("/[[...]]")) continue;
    const parent = optional.key.slice(0, -"/[[...]]".length);
    // the app and pages directories are checked separately by Next.js, and a page in app next to a catch-all in pages is allowed
    const others = routes.filter((r) => r.source === optional.source && (r.key === (parent || "/") || r.key === `${parent}/[...]`));
    if (!others.length) continue;
    findings.push({
      rule: "optional-catch-all-conflict",
      severity: "error",
      file: optional.file,
      message: `${optional.display} also matches ${others.map((r) => r.display).join(" and ")}, which ${others.map((r) => r.file).join(" and ")} already handle${others.length === 1 ? "s" : ""}. Next.js refuses to build with this.`,
      fix: "Delete one of the files, or use a required catch-all [...name] next to the page of the parent URL.",
      docs: DOCS.dynamic,
    });
  }
  return findings;
};

export const slugNameMismatch: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  const seen = new Map<string, Map<string, string[]>>(); // parent key -> param name -> files
  for (const f of ctx.appFiles) {
    const { dir, name } = split(f);
    if (!SRC_EXT.test(f) || (name !== "page" && name !== "route")) continue;
    const s = appSegments(dir);
    if (!s) continue;
    s.named.forEach((seg, i) => {
      const c = classify(seg);
      if (c.kind !== "dynamic" && c.kind !== "catchall" && c.kind !== "optional") return;
      const parent = s.norm.slice(0, i).join("/") + "|" + s.norm[i];
      const names = seen.get(parent) ?? new Map<string, string[]>();
      names.set(seg, [...(names.get(seg) ?? []), `${ctx.appDir}/${f}`]);
      seen.set(parent, names);
    });
  }
  for (const [, names] of seen) {
    if (names.size < 2) continue;
    const all = [...names.keys()];
    for (const files of names.values()) {
      findings.push({
        rule: "slug-name-mismatch",
        severity: "error",
        file: files[0]!,
        message: `Different dynamic segment names are used at the same level (${all.join(" vs ")}). Next.js refuses to build with this.`,
        fix: `Rename the folders so they all use the same parameter name, for example ${all[0]}.`,
        docs: DOCS.dynamic,
      });
    }
  }
  return findings;
};

export const dynamicSyntax: Rule = (ctx) => {
  if (!ctx.appDir) return [];
  const findings: Finding[] = [];
  const done = new Set<string>();
  for (const f of ctx.appFiles) {
    const parts = f.split("/").slice(0, -1);
    parts.forEach((seg, i) => {
      const path = parts.slice(0, i + 1).join("/");
      if (done.has(path)) return;
      done.add(path);
      const c = classify(seg);
      const file = `${ctx.appDir}/${path}`;
      if (c.kind === "invalid") {
        const optionalNonCatchAll = /^\[\[[^.].*\]\]$/.test(seg);
        findings.push({
          rule: "dynamic-segment-syntax",
          severity: "error",
          file,
          message: optionalNonCatchAll
            ? `"${seg}" is not valid: double brackets only work for optional catch-all segments, [[...name]].`
            : `"${seg}" is not a valid dynamic segment name.`,
          fix: optionalNonCatchAll ? `Rename it to [[...${seg.replace(/[\[\]]/g, "")}]] or [${seg.replace(/[\[\]]/g, "")}].` : "Use [name], [...name] or [[...name]] with balanced brackets and no slashes or dots.",
          docs: DOCS.dynamic,
        });
      }
      if ((c.kind === "catchall" || c.kind === "optional") && i < parts.length - 1) {
        const rest = parts.slice(i + 1).filter((p) => classify(p).kind !== "group");
        const hasRoute = ctx.appFiles.some((g) => g.startsWith(path + "/") && /^(?:page|route)\./.test(split(g).base) && g.split("/").length > parts.slice(0, i + 1).length + 1);
        if (rest.length > 0 && hasRoute) {
          findings.push({
            rule: "catch-all-not-last",
            severity: "error",
            file,
            message: `Catch-all segment "${seg}" must be the last segment of a route, but has nested routes below it.`,
            fix: "Move the nested routes out of the catch-all folder, or handle the extra segments inside the catch-all page.",
            docs: DOCS.dynamic,
          });
        }
      }
    });
  }
  return findings;
};
