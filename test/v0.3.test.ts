import { describe, expect, it } from "vitest";
import { applyFixes, formatGithub, runDoctor } from "../src/index.js";
import { LAYOUT, PAGE, project } from "./helpers.js";

const base = { "app/layout.tsx": LAYOUT, "app/page.tsx": PAGE };
const run = (files: Record<string, string>) => runDoctor(project({ ...base, ...files }));
const rules = (files: Record<string, string>) => run(files).findings.map((f) => f.rule);
const mw = (config: string) => `export function middleware(){}\n${config}`;

describe("folders named like build output", () => {
  it.each(["dist", "coverage"])("checks app/%s as a normal route", (name) => {
    expect(rules({ [`app/${name}/page.tsx`]: "export function Page(){ return null }" })).toEqual(["missing-default-export"]);
  });
  it("still skips node_modules", () => {
    expect(rules({ "app/node_modules/x/page.tsx": "" })).toEqual([]);
  });
});

describe("middleware runtime", () => {
  it.each(["edge", "experimental-edge"])("leaves middleware with runtime %s alone", (rt) => {
    expect(rules({ "middleware.ts": mw(`export const config = { matcher: ["/a"], runtime: '${rt}' }`) })).toEqual([]);
  });
  it("reports runtime nodejs without an automatic fix", () => {
    const r = run({ "middleware.ts": mw(`export const config = { runtime: "nodejs" }`) });
    expect(r.findings[0]).toMatchObject({ rule: "middleware-renamed-to-proxy", fix: expect.stringContaining("remove runtime from its config") });
    expect(applyFixes(r, true).applied).toEqual([]);
  });
  it.each(["// runtime: 'edge'", "export const config = { matcher: ['/a'] /* runtime: 'edge' */ }", "const other = { runtime: 'edge' }"])("still renames when the config has no runtime: %s", (config) => {
    expect(run({ "middleware.ts": mw(config) }).findings[0]?.autofix).toBeDefined();
  });
  it("flags runtime in proxy", () => {
    expect(rules({ "proxy.ts": `export function proxy(){}\nexport const config = { runtime: "nodejs" }` })).toEqual(["proxy-runtime-config"]);
    expect(rules({ "proxy.ts": `export function proxy(){}\nexport const config = { matcher: ["https://a.test/x"] }` })).toEqual([]);
  });
});

describe("formatGithub", () => {
  it("prints one annotation per finding with a prefix", () => {
    const out = formatGithub(run({ "app/a,b/page.tsx": "" }), "apps/web/");
    expect(out).toMatch(/^::error file=apps\/web\/app\/a%2Cb\/page\.tsx,title=missing-default-export::/);
    expect(out.split("\n")[0]).toContain("%0AFix: ");
    expect(out).toContain("1 error(s), 0 warning(s)");
  });
  it("prints only the summary for a clean project", () => {
    expect(formatGithub(run({}))).toBe("0 error(s), 0 warning(s)\n");
  });
});
