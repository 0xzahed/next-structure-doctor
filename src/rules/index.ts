import type { Rule } from "../types.js";
import { defaultExport, duplicateAppDirs, errorClient, globalErrorHtml, proxyRename, rootLayout, routeHandlers, slotDefault, specialFileNames } from "./files.js";
import { dynamicSyntax, optionalCatchAllConflict, routeConflicts, slugNameMismatch } from "./routes.js";

export const RULES: Rule[] = [rootLayout, defaultExport, errorClient, globalErrorHtml, slotDefault, routeHandlers, specialFileNames, proxyRename, duplicateAppDirs, routeConflicts, optionalCatchAllConflict, slugNameMismatch, dynamicSyntax];

export const RULE_IDS = [
  "root-layout-missing",
  "root-layout-html-body",
  "missing-default-export",
  "error-needs-use-client",
  "global-error-html-body",
  "parallel-slot-missing-default",
  "route-extension",
  "route-no-methods",
  "special-file-name",
  "middleware-renamed-to-proxy",
  "middleware-and-proxy",
  "proxy-runtime-config",
  "two-app-directories",
  "route-page-conflict",
  "duplicate-route",
  "app-pages-conflict",
  "optional-catch-all-conflict",
  "slug-name-mismatch",
  "dynamic-segment-syntax",
  "catch-all-not-last",
] as const;
