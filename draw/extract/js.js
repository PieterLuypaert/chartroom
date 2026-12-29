import { withoutJsComments } from "./js-comments.js";
import { all, lineFinder, METHODS, urlOf } from "./text.js";

const TYPED = String.raw`(?:\s*<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?`;
const ARGUMENTS = String.raw`((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*)`;
const MADE = new RegExp(String.raw`\b(?:const|let|var)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:await\s+)?(?:new\s+)?(?:[\w$]+\.)?(?:Router|KoaRouter|express|[Ff]astify|Hono)${TYPED}\(`, "g");
const MOUNTED = new RegExp(String.raw`\.(?:use|route)\(\s*(['"\x60])(\/[^'"\x60]*)\1\s*,${ARGUMENTS}\)`, "g");
const FETCHED = new RegExp(String.raw`\b(?:fetch|\$fetch|ofetch|useFetch)${TYPED}\(\s*(['"\x60])([^'"\x60]+)\1`, "g");
const ASKED = new RegExp(String.raw`\b(axios|ky|got|api|apiClient|client|http|request|instance|\$api)\.(get|post|put|patch|delete)${TYPED}\(\s*(['"\x60])([^'"\x60]+)\3`, "g");
const JOINED = /\s*\+\s*(?:(['"`])([^'"`]*)\1|(?:[\w$.?!]|\[[^\]]*\]|\((?:[^()]|\([^()]*\))*\))+)/y;

export function extractJs(path, source) {
  const text = withoutJsComments(source);
  const made = new Set(all(MADE, text).map((m) => m[1]));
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
  return { imports, defs: [...new Set(defs)], routes: jsRoutes(path, text, made), requests: jsRequests(text, made), mounts: jsMounts(text) };
}

// TypeScript reads `@type {import("./types").Order}` in a doc comment as an import.
const typesInDocs = (source) => all(/^\s*(?:\/\*)?\*.*@\w+\s*\{.*\bimport\(.*$/gm, source).flatMap(([line]) => all(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g, line).map((m) => m[1]));

function jsMounts(text) {
  const mounts = [];
  const add = (prefix, name) => name && mounts.push({ prefix, name: name.split(".")[0] });
  for (const m of all(MOUNTED, text)) {
    const required = /(?:^|,)\s*require\(\s*(['"])([^'"]+)\1\s*\)(?:\.[\w$]+)*\s*,?\s*$/.exec(m[3]);
    if (required) mounts.push({ prefix: m[2], spec: required[2] });
    else add(m[2], withoutCalls(m[3]).split(",").map((one) => one.trim()).filter((one) => /^[\w$.]+$/.test(one)).at(-1));
  }
  for (const m of all(/\.register\(\s*([\w$.]+)\s*,\s*\{[^}]*prefix\s*:\s*(['"`])(\/[^'"`]*)\2/g, text)) add(m[3], m[1]);
  return mounts;
}

function withoutCalls(args) {
  const outer = args.replace(/\([^()]*\)/g, "#");
  return outer === args ? args : withoutCalls(outer);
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

function jsRoutes(path, text, made) {
  const lineAt = lineFinder(text);
  const known = String.raw`\b(?:app|router|server|fastify|hono|routes|r)`;
  const routers = made.size ? String.raw`(?:${known}|(?<![\w$])(?:${[...made].map((name) => name.replaceAll("$", "\\$")).join("|")}))` : known;
  const routes = all(new RegExp(String.raw`${routers}\.(get|post|put|patch|delete|all)${TYPED}\(\s*(['"\x60])(\/[^'"\x60]*)\2`, "gi"), text)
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

function joinedFrom(text, from, start) {
  let path = start;
  JOINED.lastIndex = from;
  for (let at = from, m = JOINED.exec(text); ; m = JOINED.exec(text)) {
    if (!m) return { path, end: at };
    at = JOINED.lastIndex;
    if (m[1]) path += m[2];
    else if (/[^/]\/$/.test(path)) path += "${p}";
  }
}

function jsRequests(text, made) {
  const lineAt = lineFinder(text);
  const requests = [];
  const add = (method, raw, index) => {
    const url = urlOf(raw);
    if (url) requests.push({ m: method, ...url, line: lineAt(index) });
  };
  for (const m of all(FETCHED, text)) {
    const { path, end } = joinedFrom(text, m.index + m[0].length, m[2]);
    const closes = text.indexOf(")", end);
    const method = /method:\s*['"](\w+)['"]/.exec(text.slice(end, closes < 0 ? text.length : closes))?.[1]?.toUpperCase();
    add(METHODS.includes(method) ? method : "ANY", path, m.index);
  }
  for (const m of all(ASKED, text)) if (!made.has(m[1])) add(m[2].toUpperCase(), joinedFrom(text, m.index + m[0].length, m[4]).path, m.index);
  return requests;
}
