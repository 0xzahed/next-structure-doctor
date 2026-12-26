import { describe, expect, it } from "vitest";
import { runDoctor } from "../src/index.js";
import { LAYOUT, PAGE, project } from "./helpers.js";

const THROUGH = "export default function L({children}){ return children }";
const shell = (from: string, name = "Shell") => `import ${name === "Shell" ? "Shell" : `{ ${name} }`} from "${from}";\nexport default function L({children}){ return <${name}>{children}</${name}> }`;
const find = (files: Record<string, string>, rule: string) => runDoctor(project(files)).findings.filter((f) => f.rule === rule);

// Every case below was compared with what "next build" 16.4.5 does.
describe("root-layout-html-body", () => {
  const html = (files: Record<string, string>) => find(files, "root-layout-html-body");
  it("accepts a nested layout that renders the tags", () => {
    expect(html({ "app/layout.tsx": THROUGH, "app/[locale]/layout.tsx": LAYOUT, "app/[locale]/page.tsx": PAGE })).toEqual([]);
  });
  it("names the pages that the nested layout does not cover", () => {
    const r = html({ "app/layout.tsx": THROUGH, "app/page.tsx": PAGE, "app/[locale]/layout.tsx": LAYOUT, "app/[locale]/a/page.tsx": PAGE });
    expect(r).toHaveLength(1);
    expect(r[0]!.message).toContain("1 page(s), for example app/page.tsx");
  });
  it.each([
    ["a relative import", "../components/shell", "components/shell.tsx"],
    ["the @/ alias", "@/components/shell", "components/shell.tsx"],
    ["the @/ alias into src", "@/components/shell", "src/components/shell.tsx"],
    ["an index file", "../components/shell", "components/shell/index.tsx"],
    ["a .js import of a .tsx file", "../components/shell.js", "components/shell.tsx"],
  ])("follows %s", (_name, from, file) => {
    expect(html({ "app/layout.tsx": shell(from), [file]: LAYOUT, "app/page.tsx": PAGE })).toEqual([]);
  });
  it("follows a barrel file", () => {
    expect(html({ "app/layout.tsx": shell("@/ui", "Frame"), "ui/index.ts": 'export { Frame } from "./frame";', "ui/frame.tsx": LAYOUT, "app/page.tsx": PAGE })).toEqual([]);
  });
  it("still reports a component that does not render them", () => {
    expect(html({ "app/layout.tsx": shell("../components/shell"), "components/shell.tsx": PAGE, "app/page.tsx": PAGE })).toHaveLength(1);
  });
  it("says nothing about a component from a package", () => {
    expect(html({ "app/layout.tsx": shell("some-ui"), "app/page.tsx": PAGE })).toEqual([]);
  });
  it("ignores imports that are not rendered, comments and import loops", () => {
    expect(html({ "app/layout.tsx": `import Shell from "some-ui";\n// <html><body>\n${THROUGH}`, "app/page.tsx": PAGE })).toHaveLength(1);
    expect(html({ "app/layout.tsx": shell("../a"), "a.tsx": shell("./b"), "b.tsx": shell("./a"), "app/page.tsx": PAGE })).toHaveLength(1);
  });
});

describe("optional-catch-all-conflict", () => {
  const conflicts = (files: Record<string, string>) => find({ "app/layout.tsx": LAYOUT, ...files }, "optional-catch-all-conflict");
  it.each([
    ["a page on the parent URL", { "app/s/page.tsx": PAGE, "app/s/[[...slug]]/page.tsx": PAGE }],
    ["the home page", { "app/page.tsx": PAGE, "app/[[...slug]]/page.tsx": PAGE }],
    ["a page in a route group", { "app/(a)/s/page.tsx": PAGE, "app/s/[[...slug]]/page.tsx": PAGE }],
    ["a route handler", { "app/s/route.ts": "export function GET(){}", "app/s/[[...slug]]/page.tsx": PAGE }],
    ["a required catch-all", { "app/s/[...a]/page.tsx": PAGE, "app/s/[[...a]]/page.tsx": PAGE }],
    ["a dynamic parent", { "app/[id]/page.tsx": PAGE, "app/[id]/[[...slug]]/page.tsx": PAGE }],
    ["the pages directory", { "pages/s/index.tsx": PAGE, "pages/s/[[...slug]].tsx": PAGE }],
  ])("reports %s", (_name, files) => {
    expect(conflicts(files as unknown as Record<string, string>)).toHaveLength(1);
  });
  it.each([
    ["a dynamic page next to it", { "app/s/[id]/page.tsx": PAGE, "app/s/[[...slug]]/page.tsx": PAGE }],
    ["a static page below it", { "app/s/x/page.tsx": PAGE, "app/s/[[...slug]]/page.tsx": PAGE }],
    ["app and pages", { "app/s/page.tsx": PAGE, "pages/s/[[...slug]].tsx": PAGE }],
  ])("allows %s", (_name, files) => {
    expect(conflicts(files as unknown as Record<string, string>)).toEqual([]);
  });
});
