import { all, lineFinder, urlOf } from "./text.js";

export function extractPython(_path, text) {
  const lineAt = lineFinder(text);
  const imports = [];
  // `from x import (a,\n b)` runs over lines, as Black and Ruff write long imports.
  for (const m of all(/^[ \t]*from\s+(\.*[\w.]*)\s+import\s+(\([^)]*\)|[^\n]*)/gm, text)) {
    const names = m[2].replace(/[()\\]/g, " ").replace(/#.*$/gm, "").split(/[,\n]/).map((name) => name.trim().split(/\s+as\s+/)[0]).filter((name) => /^[\w*]+$/.test(name));
    imports.push({ spec: m[1], names });
  }
  for (const m of all(/^[ \t]*import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)/gm, text)) {
    for (const part of m[1].split(",")) imports.push({ spec: part.trim().split(/\s+as\s+/)[0], names: [] });
  }
  const defs = all(/^(?:async\s+)?(?:def|class)\s+(\w+)/gm, text).map((m) => m[1]).filter((name) => !name.startsWith("_"));
  const routes = [];
  for (const m of all(/@\w+\.(get|post|put|patch|delete|route|api_route)\(\s*['"](\/[^'"]*)['"]([^)]*)\)/g, text)) {
    const listed = /methods\s*=\s*\[\s*['"](\w+)['"]/.exec(m[3])?.[1]?.toUpperCase();
    const method = ["route", "api_route"].includes(m[1]) ? listed ?? "GET" : m[1].toUpperCase();
    routes.push({ m: method, p: m[2].replace(/<(?:\w+:)?(\w+)>/g, ":$1").replace(/\{(\w+)\}/g, ":$1"), line: lineAt(m.index) });
  }
  const requests = [];
  for (const m of all(/\b(?:requests|httpx|client|session|self\.client|self\.session)\.(get|post|put|patch|delete)\(\s*f?(['"])([^'"]+)\2/g, text)) {
    const url = urlOf(m[3]);
    if (url) requests.push({ m: m[1].toUpperCase(), ...url, line: lineAt(m.index) });
  }
  const prefix = /\b(?:APIRouter\([^)]*?\bprefix|Blueprint\([^)]*?\burl_prefix)\s*=\s*['"](\/[^'"]*)['"]/.exec(text)?.[1] ?? "";
  const mounts = all(/\.(?:include_router|register_blueprint)\(\s*([\w.]+)[^)]*?\b(?:url_)?prefix\s*=\s*['"](\/[^'"]*)['"]/g, text).map((m) => ({ prefix: m[2], name: m[1].split(".")[0] }));
  return { imports, defs: [...new Set(defs)], routes, requests, prefix, mounts };
}
