import { describe, expect, it } from "vitest";
import { runDoctor } from "../src/index.js";
import { LAYOUT, PAGE, project } from "./helpers.js";

const rules = (files: Record<string, string>, pkg?: object) => runDoctor(project(files, pkg)).findings.map((f) => f.rule);

describe("healthy projects", () => {
  it("passes a standard layout", () => {
    expect(rules({ "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE, "app/blog/[slug]/page.tsx": PAGE, "app/api/users/route.ts": "export async function GET(){return Response.json([])}" })).toEqual([]);
  });
  it("passes src/app, route groups with their own root layouts, slots and private folders", () => {
    expect(
      rules({
        "src/app/(shop)/layout.tsx": LAYOUT,
        "src/app/(shop)/page.tsx": PAGE,
        "src/app/(auth)/layout.tsx": LAYOUT,
        "src/app/(auth)/login/page.tsx": PAGE,
        "src/app/@modal/page.tsx": PAGE,
        "src/app/@modal/default.tsx": "export default function D(){ return null }",
        "src/app/_components/Page.tsx": PAGE,
        "src/app/(shop)/@cart/(.)item/page.tsx": PAGE,
        "src/app/(shop)/@cart/default.tsx": "export default function D(){ return null }",
      }),
    ).toEqual([]);
  });
});

describe("layout rules", () => {
  it("flags missing root layout", () => {
    expect(rules({ "app/page.tsx": PAGE })).toContain("root-layout-missing");
  });
  it("flags root layout without html/body", () => {
    const r = runDoctor(project({ "app/layout.tsx": "export default function L({children}){return <div>{children}</div>}", "app/page.tsx": PAGE }));
    expect(r.findings.find((f) => f.rule === "root-layout-html-body")?.message).toContain("<html> and <body>");
  });
  it("requires a layout in each top-level group when there is no root layout", () => {
    expect(rules({ "app/(a)/page.tsx": PAGE, "app/(a)/layout.tsx": LAYOUT, "app/(b)/other/page.tsx": PAGE })).toEqual(["root-layout-missing"]);
  });
  it("does not complain about an app dir with no routes", () => {
    expect(rules({ "app/_x/y.ts": "" })).toEqual([]);
  });
});

describe("export rules", () => {
  it("flags missing default export in page and layout", () => {
    const r = rules({ "app/layout.tsx": `export const x = <html><body/></html>`, "app/page.tsx": `export function Page(){return null}` });
    expect(r.filter((x) => x === "missing-default-export")).toHaveLength(2);
  });
  it("accepts export { X as default }", () => {
    expect(rules({ "app/layout.tsx": LAYOUT, "app/page.tsx": `function P(){return null}\nexport { P as default }` })).toEqual([]);
  });
  it("flags error.tsx without use client, accepts it after comments", () => {
    const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE };
    expect(rules({ ...base, "app/error.tsx": PAGE })).toContain("error-needs-use-client");
    expect(rules({ ...base, "app/error.tsx": `// boundary\n/* x */\n'use client'\n${PAGE}` })).toEqual([]);
    expect(rules({ ...base, "app/global-error.tsx": `"use client"\n${LAYOUT}` })).toEqual([]);
  });
  it("global-error must render html and body", () => {
    const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE };
    const r = rules({ ...base, "app/global-error.tsx": `"use client"\n${PAGE}` });
    expect(r).toEqual(["global-error-html-body"]);
  });
  it("requires a default export in error files", () => {
    const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE };
    expect(rules({ ...base, "app/error.tsx": `"use client"\nexport function E(){return null}` })).toEqual(["missing-default-export"]);
  });
});

describe("route handlers", () => {
  const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE };
  it("warns on route.tsx and on no methods", () => {
    const r = rules({ ...base, "app/api/a/route.tsx": "export const dynamic = 'force-dynamic'" });
    expect(r).toEqual(expect.arrayContaining(["route-extension", "route-no-methods"]));
  });
  it("accepts several method export styles", () => {
    expect(rules({ ...base, "app/api/a/route.ts": "export const POST = async () => new Response()" })).toEqual([]);
    expect(rules({ ...base, "app/api/b/route.ts": "const h = () => new Response()\nexport { h as GET }" })).toEqual([]);
    expect(rules({ ...base, "app/api/c/route.ts": "export * from './handlers'" })).toEqual([]);
  });
});

describe("route conflicts", () => {
  const base = { "app/layout.tsx": LAYOUT };
  it("page and route in the same folder", () => {
    expect(rules({ ...base, "app/x/page.tsx": PAGE, "app/x/route.ts": "export function GET(){}" })).toContain("route-page-conflict");
  });
  it("two groups resolving to the same URL", () => {
    const r = runDoctor(project({ ...base, "app/(a)/about/page.tsx": PAGE, "app/(b)/about/page.tsx": PAGE }));
    const f = r.findings.filter((x) => x.rule === "duplicate-route");
    expect(f).toHaveLength(2);
    expect(f[0]?.message).toContain("/about");
  });
  it("parallel slot page next to parent page is fine", () => {
    expect(rules({ ...base, "app/page.tsx": PAGE, "app/@team/page.tsx": PAGE, "app/@team/default.tsx": PAGE })).toEqual([]);
  });
  it("app vs pages", () => {
    expect(rules({ ...base, "app/about/page.tsx": PAGE, "pages/about.tsx": PAGE })).toContain("app-pages-conflict");
    expect(rules({ ...base, "app/page.tsx": PAGE, "pages/index.tsx": PAGE })).toContain("app-pages-conflict");
    expect(rules({ ...base, "app/api/x/route.ts": "export function GET(){}", "pages/api/x.ts": "" })).toContain("app-pages-conflict");
  });
  it("ignores pages special files", () => {
    expect(rules({ ...base, "app/page.tsx": PAGE, "pages/_app.tsx": "", "pages/404.tsx": "" })).toEqual([]);
  });
  it("different dynamic names at one level", () => {
    expect(rules({ ...base, "app/[id]/page.tsx": PAGE, "app/[slug]/edit/page.tsx": PAGE })).toContain("slug-name-mismatch");
    expect(rules({ ...base, "app/u/[id]/page.tsx": PAGE, "app/u/[id]/edit/page.tsx": PAGE })).toEqual([]);
  });
});

describe("dynamic segment syntax", () => {
  const base = { "app/layout.tsx": LAYOUT };
  it("flags [[slug]] and unbalanced brackets", () => {
    const r = runDoctor(project({ ...base, "app/[[slug]]/page.tsx": PAGE, "app/[open/page.tsx": PAGE }));
    const f = r.findings.filter((x) => x.rule === "dynamic-segment-syntax");
    expect(f).toHaveLength(2);
    expect(f.find((x) => x.file.includes("[[slug]]"))?.message).toContain("optional catch-all");
  });
  it("accepts valid forms", () => {
    expect(rules({ ...base, "app/[a]/page.tsx": PAGE, "app/docs/[...slug]/page.tsx": PAGE, "app/shop/[[...cat]]/page.tsx": PAGE })).toEqual([]);
  });
  it("catch-all must be last", () => {
    expect(rules({ ...base, "app/[...all]/x/page.tsx": PAGE })).toContain("catch-all-not-last");
  });
});

describe("special file names", () => {
  const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE };
  it("flags wrong case as auto-fixable and misspellings as manual", () => {
    const r = runDoctor(project({ ...base, "app/about/Page.tsx": PAGE, "app/not_found.tsx": PAGE }));
    const caseF = r.findings.find((f) => f.file.endsWith("Page.tsx"));
    const miss = r.findings.find((f) => f.file.endsWith("not_found.tsx"));
    expect(caseF?.autofix).toBeDefined();
    expect(miss?.rule).toBe("special-file-name");
  });
  it("ignores private folders", () => {
    expect(rules({ ...base, "app/_ui/Layout.tsx": PAGE })).toEqual([]);
  });
});

describe("proxy rename", () => {
  const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE };
  it("warns for next 16, silent for next 15", () => {
    expect(rules({ ...base, "middleware.ts": "export function middleware(){}" })).toContain("middleware-renamed-to-proxy");
    expect(rules({ ...base, "middleware.ts": "export function middleware(){}" }, { dependencies: { next: "^15.2.0" } })).toEqual([]);
  });
  it("errors when both exist", () => {
    expect(rules({ ...base, "middleware.ts": "", "proxy.ts": "" })).toContain("middleware-and-proxy");
  });
  it("finds src/middleware.ts", () => {
    expect(rules({ "src/app/layout.tsx": LAYOUT, "src/app/page.tsx": PAGE, "src/middleware.ts": "export default function m(){}" })).toContain("middleware-renamed-to-proxy");
  });
});

describe("misc", () => {
  it("ignore option and sorting", () => {
    const root = project({ "app/page.tsx": PAGE, "middleware.ts": "export function middleware(){}" });
    const all = runDoctor(root);
    expect(all.findings[0]?.severity).toBe("error");
    expect(runDoctor(root, { ignore: ["root-layout-missing"] }).findings.map((f) => f.rule)).not.toContain("root-layout-missing");
  });
  it("two app directories", () => {
    expect(rules({ "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE, "src/app/page.tsx": PAGE })).toContain("two-app-directories");
  });
  it("no app dir", () => {
    const r = runDoctor(project({ "pages/index.tsx": PAGE }));
    expect(r.appDir).toBeNull();
    expect(r.findings).toEqual([]);
  });
});

describe("regressions found on official Next.js examples", () => {
  const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE };
  it("accepts re-exported default", () => {
    expect(rules({ ...base, "app/admin/[...slug]/page.tsx": `export { default } from "../page"`, "app/admin/page.tsx": PAGE })).toEqual([]);
  });
  it("accepts destructured method exports", () => {
    expect(rules({ ...base, "app/api/a/route.ts": "export const { GET, POST } = serve(x)" })).toEqual([]);
  });
  it("accepts a root layout inside a dynamic segment", () => {
    expect(rules({ "app/[lang]/layout.tsx": LAYOUT, "app/[lang]/page.tsx": PAGE })).toEqual([]);
  });
  it("still checks html/body in that layout", () => {
    expect(rules({ "app/[lang]/layout.tsx": "export default function L({children}){return children}", "app/[lang]/page.tsx": PAGE })).toEqual(["root-layout-html-body"]);
  });
});

describe("parallel route slots", () => {
  const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE, "app/@team/page.tsx": PAGE };
  it("errors on Next 16 and warns on older versions when a slot has no default", () => {
    const r16 = runDoctor(project(base)).findings.find((f) => f.rule === "parallel-slot-missing-default");
    expect(r16?.severity).toBe("error");
    const r15 = runDoctor(project(base, { dependencies: { next: "15.2.0" } })).findings.find((f) => f.rule === "parallel-slot-missing-default");
    expect(r15?.severity).toBe("warning");
  });
  it("accepts a slot with default.tsx, including nested slot routes", () => {
    expect(rules({ ...base, "app/@team/default.tsx": "export default function D(){return null}", "app/@team/settings/page.tsx": PAGE })).toEqual([]);
  });
  it("reports each slot once", () => {
    const r = rules({ ...base, "app/@team/a/page.tsx": PAGE, "app/@team/b/page.tsx": PAGE });
    expect(r.filter((x) => x === "parallel-slot-missing-default")).toHaveLength(1);
  });
});
