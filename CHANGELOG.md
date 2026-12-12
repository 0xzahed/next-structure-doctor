# Changelog

## 0.2.0 - 2026-12-12

- New rule `global-error-html-body`: `global-error` replaces the root layout, so it must render `<html>` and `<body>`.
- New rule `parallel-slot-missing-default`: every `@slot` needs a `default` file (error on Next.js 16, warning before).
- `missing-default-export` now also covers `error` and `global-error`.
- Checked against 88 official Next.js examples with no new false positives.

## 0.1.1 - 2026-12-12

- Better npm discoverability: clearer description, more accurate keywords, README FAQ, and an `llms.txt` summary for AI assistants. No code changes.

## 0.1.0

- First release: 16 structure rules, `--json`, `--plan`, `--fix` (renames only), `--dry-run`.
