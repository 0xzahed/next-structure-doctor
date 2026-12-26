# Changelog

## 0.4.0 - 2026-12-26

Fixed

- `root-layout-html-body` no longer reports a root layout that gets `<html>` and `<body>` from a component it renders, or from a nested layout such as `app/[locale]/layout.tsx`. When only some pages are covered, it names one that is not.
- `global-error-html-body` also follows components.

Added

- New rule `optional-catch-all-conflict`: `/s/page.tsx` next to `/s/[[...slug]]/page.tsx`, or `[...slug]` next to `[[...slug]]`. `next build` fails on both.
- Both rules were compared with 15 real `next build` runs on Next.js 16, and give no warnings on the 88 official App Router examples.

## 0.3.0 - 2026-12-23

Fixed

- Routes in folders named `dist` or `coverage`, such as `app/coverage/page.tsx`, are now checked. They were skipped.
- `middleware` that sets the Edge runtime is no longer reported or renamed. `proxy` does not support the Edge runtime.
- `middleware` that sets `runtime: "nodejs"` is still reported, but `--fix` leaves it alone, because `proxy` rejects that option.
- TypeScript projects that compile to CommonJS with `module: node16` can import the package (error TS1479).

Added

- New rule `proxy-runtime-config`: `proxy` must not set `runtime` in its config.
- `--github` prints GitHub Actions annotations, so findings show up on the pull request. Also available as `formatGithub`.

## 0.2.0 - 2026-12-12

- New rule `global-error-html-body`: `global-error` replaces the root layout, so it must render `<html>` and `<body>`.
- New rule `parallel-slot-missing-default`: every `@slot` needs a `default` file (error on Next.js 16, warning before).
- `missing-default-export` now also covers `error` and `global-error`.
- Checked against 88 official Next.js examples with no new false positives.

## 0.1.1 - 2026-12-12

- Better npm discoverability: clearer description, more accurate keywords, README FAQ, and an `llms.txt` summary for AI assistants. No code changes.

## 0.1.0

- First release: 16 structure rules, `--json`, `--plan`, `--fix` (renames only), `--dry-run`.
