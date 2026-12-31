import { addressAt, argumentsAfter, jsStringAt } from "./address.js";
import { withoutJsComments } from "./js-comments.js";
import { withoutSamples } from "./js-samples.js";
import { jsExports, jsImports } from "./js-names.js";
import { jsMounts, routersGiven, routersMade, routesOn, TYPED } from "./js-routers.js";
import { all, lineFinder, METHODS, urlOf } from "./text.js";

const FETCHED = new RegExp(String.raw`\b(?:fetch|\$fetch|ofetch|useFetch)${TYPED}\(`, "g");
const ASKED = new RegExp(String.raw`\b(axios|ky|got|api|apiClient|client|http|request|instance|\$api)\s*\.\s*(get|post|put|patch|delete)${TYPED}\(`, "g");
const METHOD_NAMED = /(?<![\w$.])(['"]?)method\1\s*:\s*(['"`])(\w+)\2/g;

export function extractJs(path, source) {
  const text = withoutSamples(withoutJsComments(source));
  const routers = routersMade(text);
  const { made } = routers;
  const { imports, bindings } = jsImports(text);
  for (const spec of typesInDocs(source)) if (!imports.some((one) => one.spec === spec)) imports.push({ spec, names: [] });
  const defs = all(/(?:^|\n)\s*export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([\w$]+)/g, text).map((m) => m[1]);
  const { routes, calls } = routesOn(text, routers);
  const mounts = jsMounts(text, calls, routers);
  const areApart = made.length > 1 || made.some((one) => one.prefix) || mounts.some((one) => !one.spec && made.some(({ id }) => id === one.name));
  return {
    imports, bindings, ...jsExports(text), defs: [...new Set(defs)], routes: [...lined(areApart ? routes : routes.map(({ on, ...route }) => route), text), ...nextRoutes(path, text)], requests: jsRequests(text, new Set([...made.map((one) => one.name), ...mockedBy(bindings)])),
    mounts, routers: new Map(made.map((one) => [one.id, one.prefix])), gives: routersGiven(text, routers),
  };
}

const mockedBy = (bindings) => [...bindings].filter(([, { spec }]) => /^msw(\/|$)/.test(spec)).map(([name]) => name);

// TypeScript reads `@type {import("./types").Order}` in a doc comment as an import.
const typesInDocs = (source) => all(/^\s*(?:\/\*)?\*.*@\w+\s*\{.*\bimport\(.*$/gm, source).flatMap(([line]) => all(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g, line).map((m) => m[1]));

function lined(routes, text) {
  const lineAt = lineFinder(text);
  return routes.map(({ index, ...route }) => ({ ...route, line: lineAt(index) }));
}

function nextRoutes(path, text) {
  const lineAt = lineFinder(text);
  const routes = [];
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

function methodOfFetch(text, end) {
  const options = argumentsAfter(text, end);
  if (!options) return "ANY";
  const { all: whole, outer } = options;
  const isWritten = /^\s*,\s*\{/.test(whole);
  if (/^[\s,]*$/.test(whole) || (isWritten && !/\.\.\.|\bmethod\b/.test(outer))) return "GET";
  const named = new Set(all(METHOD_NAMED, isWritten && /\bmethod\b/.test(outer) ? outer : whole).map((m) => m[3].toUpperCase()));
  const [method] = named;
  return named.size === 1 && METHODS.includes(method) ? method : "ANY";
}

function jsRequests(text, answering) {
  const lineAt = lineFinder(text);
  const requests = [];
  const add = (m, methodOf) => {
    const address = addressAt(text, m.index + m[0].length, jsStringAt);
    const url = address && urlOf(address.path);
    if (url) requests.push({ m: methodOf(address.end), ...url, line: lineAt(m.index) });
  };
  for (const m of all(FETCHED, text)) add(m, (end) => methodOfFetch(text, end));
  for (const m of all(ASKED, text)) if (!answering.has(m[1])) add(m, () => m[2].toUpperCase());
  return requests;
}
