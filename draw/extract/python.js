import { addressAt, argumentsAfter, pythonStringAt } from "./address.js";
import { withoutPythonComments } from "./comments.js";
import { all, lineFinder, madeIn, methodsIn, urlOf } from "./text.js";

export function extractPython(_path, source) {
  const text = withoutPythonComments(source);
  const lineAt = lineFinder(text);
  const imports = [];
  const bindings = new Map();
  // `from x import (a,\n b)` runs over lines, as Black and Ruff write long imports, and so does what ends in a backslash.
  const importing = text.replace(/\\\r?\n/g, " ");
  for (const m of all(/^[ \t]*from\s+(\.*[\w.]*)\s+import\s+(\([^)]*\)|[^\n]*)/gm, importing)) {
    const parts = m[2].replace(/[()\\]/g, " ").split(/[,\n]/).map((name) => name.trim().split(/\s+as\s+/)).filter(([name]) => /^[\w*]+$/.test(name));
    for (const [name, local = name] of parts) bindings.set(local, { spec: m[1], name });
    imports.push({ spec: m[1], names: parts.map(([name]) => name) });
  }
  for (const m of all(/^[ \t]*import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)/gm, importing)) {
    for (const part of m[1].split(",")) {
      const [spec, local = spec] = part.trim().split(/\s+as\s+/);
      bindings.set(local, { spec, name: "*" });
      imports.push({ spec, names: [] });
    }
  }
  const defs = all(/^(?:async\s+)?(?:def|class)\s+(\w+)/gm, text).map((m) => m[1]).filter((name) => !name.startsWith("_"));
  const { made, idAt } = madeIn(routersMade(text));
  const routes = [];
  // A router of another file has the path it is given there.
  const routerAt = (name, index) => (made.some((one) => one.name === name) ? (made.length > 1 ? idAt(name, index) : null) : bindings.has(name) ? name : null);
  for (const m of all(/@(\w+)\.(get|post|put|patch|delete|route|api_route)\(\s*['"](\/[^'"]*|)['"]([^)]*)\)/g, text)) {
    const methods = ["route", "api_route"].includes(m[2]) ? methodsIn(m[4], "GET") : [m[2].toUpperCase()];
    const on = routerAt(m[1], m.index);
    for (const method of methods) routes.push({ ...(on && { on }), m: method, p: m[3].replace(/<(?:\w+:)?(\w+)>/g, ":$1").replace(/\{(\w+)\}/g, ":$1"), line: lineAt(m.index) });
  }
  const requests = [];
  for (const m of all(/\b(?:requests|httpx|client|session|self\.client|self\.session)\.(get|post|put|patch|delete)\(/g, text)) {
    const address = addressAt(text, m.index + m[0].length, pythonStringAt);
    const url = address && urlOf(address.path);
    if (url) requests.push({ m: m[1].toUpperCase(), ...url, line: lineAt(m.index) });
  }
  const prefix = all(/\b(?:APIRouter|Blueprint)\(/g, text).map((m) => prefixIn(text, m.index + m[0].length)).find(Boolean) ?? "";
  return { imports, bindings, defs: [...new Set(defs)], routes, requests, prefix, routers: new Map(made.map((one) => [one.id, one.prefix])), mounts: mountsIn(text, idAt, bindings) };
}

const prefixIn = (text, from) => /\b(?:url_)?prefix\s*=\s*['"](\/[^'"]*)['"]/.exec(argumentsAfter(text, from)?.outer ?? "")?.[1] ?? "";
// Flask takes the url_prefix of register_blueprint, an empty one too, instead of the blueprint's own.
const isGiven = (text, from) => /\burl_prefix\s*=\s*['"]/.test(argumentsAfter(text, from)?.outer ?? "");
const lineBefore = (text, index) => text.slice(text.lastIndexOf("\n", index - 1) + 1, index);

function routersMade(text) {
  return all(/(?:FastAPI|Flask|Router|Blueprint)\(/g, text).flatMap((m) => {
    const name = /(?<![\w.])(\w+)\s*(?::[^=]+)?=\s*(?:\w+\.)*\w*$/.exec(lineBefore(text, m.index))?.[1];
    return name ? [{ name, at: m.index, prefix: prefixIn(text, m.index + m[0].length) }] : [];
  });
}

// After import routers.orders the name of the module has a dot in it: routers.orders.router.
function nameIn(parts, bindings) {
  const length = parts.findLastIndex((_part, at) => at > 0 && bindings.has(parts.slice(0, at).join(".")));
  const end = length < 0 ? 1 : length;
  return { name: parts.slice(0, end).join("."), member: parts[end] };
}

function mountsIn(text, idAt, bindings) {
  return all(/\.(include_router|register_blueprint)\(\s*(\w+(?:\.\w+)*)/g, text).map((m) => {
    const on = idAt(/(?<![\w.])\w+$/.exec(lineBefore(text, m.index))?.[0], m.index);
    const { name, member } = nameIn(m[2].split("."), bindings);
    const own = member ? undefined : idAt(name, m.index);
    const isInstead = m[1] === "register_blueprint" && isGiven(text, m.index + m[0].length);
    return { prefix: prefixIn(text, m.index + m[0].length), name: own ?? name, ...(member && { member }), ...(on && { on }), ...(isInstead && { isInstead }) };
  });
}
