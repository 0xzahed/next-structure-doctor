# next-structure-doctor

[![npm](https://img.shields.io/npm/v/next-structure-doctor)](https://www.npmjs.com/package/next-structure-doctor) [![CI](https://github.com/0xzahed/next-structure-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/0xzahed/next-structure-doctor/actions) [![license](https://img.shields.io/npm/l/next-structure-doctor)](LICENSE)

Checks a Next.js **App Router** project against the official file conventions, tells you what is wrong in plain words with a docs link, and writes a fix plan.

```bash
npx next-structure-doctor
```

- Zero dependencies, Node 18.3+
- Every finding links to the Next.js docs page that defines the rule
- `--json` output for CI and AI coding agents, `--github` annotations on pull requests, `--plan` writes `PLAN.md`
- `--fix` only renames files, and only when your git tree is clean
- Tested against 88 official Next.js examples with no false positives

> There is an older unrelated package called `next-doctor`. This one is `next-structure-doctor` and only looks at folder and file structure.

## Example

```text
error   app/api/health/page.tsx  route-page-conflict
        a page and a route handler both resolve to /api/health: app/api/health/page.tsx, app/api/health/route.ts
        fix: Move the route handler into a nested folder (for example app/api/...), or delete one of the two files.
        https://nextjs.org/docs/app/api-reference/file-conventions/route

error   app/blog/[id]/page.tsx  slug-name-mismatch
        Different dynamic segment names are used at the same level ([id] vs [slug]). Next.js refuses to build with this.

warning middleware.ts  middleware-renamed-to-proxy
        The middleware file convention is deprecated and renamed to proxy.
        fix: Rename middleware.ts to proxy.ts and rename the exported function to proxy.

6 error(s), 2 warning(s)  (2 auto-fixable with --fix)
```

## Usage

```
next-structure-doctor [project-dir] [options]

  --json              machine-readable JSON
  --github            GitHub Actions annotations, shown on the pull request
  --plan              also write PLAN.md (--plan-file <path> to choose where)
  --fix               apply safe automatic fixes (renames only)
  --dry-run           with --fix: show what would change
  --force             with --fix: allow a dirty git tree or a non-git folder
  --app-dir <dir>     app directory (default: app, then src/app)
  --ignore <rule>     skip a rule, repeatable
  --fail-on <level>   error (default) | warning | never
  --rules             list rule ids
```

Exit codes: `0` ok, `1` findings at or above `--fail-on`, `2` usage or setup problem (for example no app directory).

### In CI

```yaml
- run: npx next-structure-doctor --github --fail-on warning
```

`--github` puts every finding on the file in the pull request. Leave it out for plain text.

### For AI agents

`--json` prints `{ appDir, nextMajor, findings: [{ rule, severity, file, message, fix, docs, autofix? }], summary }`.
Tell your agent: "run `npx next-structure-doctor --json`, fix every finding, run it again until it exits 0".

## Rules

| Rule | Severity | What it catches |
| --- | --- | --- |
| `root-layout-missing` | error | pages exist but no layout sits above them |
| `root-layout-html-body` | error | no layout renders `<html>` and `<body>` for a page. Components that the layout uses and nested layouts such as `app/[locale]/layout` count |
| `missing-default-export` | error | page, layout, loading, not-found, template, default, error or global-error without a default export |
| `error-needs-use-client` | error | `error` or `global-error` without `'use client'` |
| `global-error-html-body` | error | `global-error` does not render its own `<html>` and `<body>` |
| `parallel-slot-missing-default` | error on Next 16, warning before | a parallel route `@slot` has no `default` file |
| `route-page-conflict` | error | `page` and `route` resolve to the same URL |
| `duplicate-route` | error | two files resolve to the same URL (for example through route groups) |
| `optional-catch-all-conflict` | error | `[[...slug]]` next to a page of the parent URL or next to `[...slug]`. `next build` fails |
| `app-pages-conflict` | error | same URL in `app` and `pages` |
| `slug-name-mismatch` | error | `[id]` and `[slug]` at the same level |
| `dynamic-segment-syntax` | error | `[[slug]]`, unbalanced brackets |
| `catch-all-not-last` | error | routes nested below `[...slug]` |
| `middleware-and-proxy` | error | both `middleware` and `proxy` exist (Next.js 16) |
| `proxy-runtime-config` | error | `proxy` sets `runtime`, which Next.js rejects |
| `middleware-renamed-to-proxy` | warning | `middleware.ts` on Next.js 16+, auto-fixable. Not reported when it sets the Edge runtime, which `proxy` does not support |
| `special-file-name` | warning | `Page.tsx`, `not_found.tsx` and similar names Next.js ignores; wrong-case names are auto-fixable |
| `route-extension` | warning | `route.tsx` / `route.jsx` (docs list `.js` and `.ts`) |
| `route-no-methods` | warning | route file exports no HTTP method |
| `two-app-directories` | warning | both `app` and `src/app` exist |

Colocated files, `_private` folders, `@slots` and intercepting routes `(.)x` are understood and never reported as routes.

## Limits

- It reads files with simple pattern matching, not a full TypeScript parse. Unusual export styles can be missed or misreported; open an issue with the file.
- A custom `pageExtensions` setting in `next.config` is not read.
- Rules follow the current docs; the Next.js version is read from `node_modules/next` or `package.json`, and Next.js 16 only rules are skipped for older versions.
- `--fix` never edits code beyond renaming the `middleware` export to `proxy`.

## API

```ts
import { runDoctor } from "next-structure-doctor";
const { findings, summary } = runDoctor("./my-app", { ignore: ["route-no-methods"] });
```

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). New rules need a link to the official docs page that defines the behaviour.

## FAQ

**How do I check my Next.js App Router folder structure?**
Run `npx next-structure-doctor` in the project root. It lists structural problems with a link to the relevant Next.js docs page.

**Is there a Next.js linter for route and layout mistakes that ESLint misses?**
`next-structure-doctor` checks file and folder structure (missing root layout, route/page conflicts, duplicate routes, invalid dynamic segments), which code linters do not look at.

**Can an AI coding agent use it?**
Yes. `--json` prints machine-readable findings and `--plan` writes a fix plan. Exit code `0` means clean, `1` means findings, `2` means a usage error.

**Does it replace `next build`?**
No. It is a fast structural check that runs without building. It does not type-check or compile your code.

## License

MIT
