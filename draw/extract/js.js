import { withoutJsComments } from "./js-comments.js";
import { all, lineFinder, METHODS, urlOf } from "./text.js";

export function extractJs(path, source) {
  const text = withoutJsComments(source);
  const imports = [];
  for (const m of all(/(?:^|[;\n])\s*import\s+(?:type\s+)?([\w*{}\s,$]+?)\s+from\s+['"]([^'"]+)['"]/g, text)) imports.push({ spec: m[2], names: importNames(m[1]) });
  for (const m of all(/(?:^|[;\n])\s*import\s+['"]([^'"]+)['"]/g, text)) imports.push({ spec: m[1], names: [] });
  for (const m of all(/(?:^|[;\n])\s*export\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g, text)) imports.push({ spec: m[1], names: [] });
  const bound = new Set();
  for (const m of all(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g, text)) {
    imports.push({ spec: m[2], names: [m[1]] });
    bound.add(m[2]);
  }
  for (const m of all(/\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g, text)) if (!bound.has(m[1])) imports.push({ spec: m[1], names: [] });
  for (const spec of typesInDocs(source)) if (!imports.some((one) => one.spec === spec)) imports.push({ spec, names: [] });
  const defs = all(/(?:^|\n)\s*export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([\w$]+)/g, text).map((m) => m[1]);
  return { imports, defs: [...new Set(defs)], routes: jsRoutes(path, text), requests: jsRequests(text), mounts: jsMounts(text) };
}

// TypeScript reads `@type {import("./types").Order}` in a doc comment as an import.
const typesInDocs = (source) => all(/^\s*(?:\/\*)?\*.*@\w+\s*\{.*\bimport\(.*$/gm, source).flatMap(([line]) => all(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g, line).map((m) => m[1]));

function jsMounts(text) {
  const mounts = [];
  const add = (prefix, name) => name && mounts.push({ prefix, name: name.split(".")[0] });
  for (const m of all(/\.(?:use|route)\(\s*(['"`])(\/[^'"`]*)\1\s*,([^)]*)\)/g, text)) add(m[2], m[3].split(",").map((one) => one.trim()).filter((one) => /^[\w$.]+$/.test(one)).at(-1));
  for (const m of all(/\.register\(\s*([\w$.]+)\s*,\s*\{[^}]*prefix\s*:\s*(['"`])(\/[^'"`]*)\2/g, text)) add(m[3], m[1]);
  return mounts;
}

function importNames(clause) {
  const names = [];
  const braces = /\{([^}]*)\}/.exec(clause);
  if (braces) for (const part of braces[1].split(",")) {
    const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
    if (name) names.push(name);
  }
  const lead = clause.replace(/\{[^}]*\}/, "").split(",")[0].trim();
  if (lead && !lead.startsWith("*")) names.unshift(lead);
  return names;
}

function jsRoutes(path, text) {
  const lineAt = lineFinder(text);
  const routes = all(/\b(?:app|router|server|fastify|hono|routes|r)\.(get|post|put|patch|delete|all)\(\s*(['"`])(\/[^'"`]*)\2/gi, text)
    .map((m) => ({ m: m[1].toUpperCase() === "ALL" ? "ANY" : m[1].toUpperCase(), p: m[3], line: lineAt(m.index) }));
  const appRoute = /(?:^|\/)app\/(.*?)\/?route\.[cm]?[jt]sx?$/.exec(path);
  if (appRoute) {
    const url = nextPath(appRoute[1]);
    for (const m of all(/export\s+(?:async\s+function|function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g, text)) routes.push({ m: m[1], p: url, line: lineAt(m.index) });
  }
  const pagesApi = /(?:^|\/)pages\/(api\/.*?)\.[cm]?[jt]sx?$/.exec(path);
  if (pagesApi) routes.push({ m: "ANY", p: nextPath(pagesApi[1].replace(/\/index$/, "")), line: 1 });
  return routes;
}

// Next.js: (group) and @slot folders are left out of the URL, and [id] is a parameter.
function nextPath(folders) {
  const parts = folders.split("/").filter((part) => part && !/^\(.*\)$/.test(part) && !part.startsWith("@"));
  return `/${parts.map((part) => part.replace(/^\[\.{3}(.+)\]$/, ":$1").replace(/^\[(.+)\]$/, ":$1")).join("/")}`.replace(/\/$/, "") || "/";
}

function jsRequests(text) {
  const lineAt = lineFinder(text);
  const requests = [];
  const add = (method, raw, index) => {
    const url = urlOf(raw);
    if (url) requests.push({ m: method, ...url, line: lineAt(index) });
  };
  for (const m of all(/\b(?:fetch|\$fetch|ofetch|useFetch)\(\s*(['"`])([^'"`]+)\1([^)]*)/g, text)) {
    const method = /method:\s*['"](\w+)['"]/.exec(m[3])?.[1]?.toUpperCase();
    add(METHODS.includes(method) ? method : "ANY", m[2], m.index);
  }
  for (const m of all(/\b(?:axios|ky|got|api|apiClient|client|http|request|instance|\$api)\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2/g, text)) add(m[1].toUpperCase(), m[3], m.index);
  return requests;
}
