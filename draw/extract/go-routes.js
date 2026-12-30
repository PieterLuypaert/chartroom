import { all, joinUrl, lineFinder, METHODS } from "./text.js";

const VERB = "GET|POST|PUT|PATCH|DELETE";
const CALLED = new RegExp(String.raw`(?<![\w.])([\w.]*)\.(${VERB}|Get|Post|Put|Patch|Delete)\(\s*"([^"]*)"(\s*,)?`, "g");
const HANDLED = new RegExp(String.raw`(?<![\w.])([\w.]*)\.(?:HandleFunc|Handle)\(\s*"(?:(${VERB})\s+)?(\/[^"]*|)"`, "g");
const GROUPED = /(?<![\w.])([\w.]+)\s*:?=\s*([\w.]+)\.(?:Group\(\s*"([^"]*)"|PathPrefix\(\s*"([^"]*)"\s*\)(?:\s*\.\s*\w+\([^()]*\))*?\s*\.\s*Subrouter\(\s*\))/g;
const NESTED = /(?<![\w.])([\w.]*)\.(?:Route|Group)\(\s*(?:"([^"]*)"\s*,\s*)?func\(\s*(\w+)[^)]*\)\s*\{/g;
const ASKS = /^R$|client|request/i;
const MAX_DEPTH = 10;
const LONGEST_NAME = 200;

export function goRoutes(text) {
  const lineAt = lineFinder(text);
  const groupAt = groupsOf(text);
  const routes = [];
  for (const m of all(HANDLED, text)) {
    const group = pathAt(groupAt, receiverOf(text, m), m.index);
    if (group === null && !m[3]) continue;
    const methods = m[2] ? [m[2]] : methodsAfter(text, m.index + m[0].length);
    for (const method of methods) routes.push({ m: method, p: group === null ? m[3] : joinUrl(group, m[3]), line: lineAt(m.index) });
  }
  for (const m of all(CALLED, text)) {
    const receiver = receiverOf(text, m);
    const group = pathAt(groupAt, receiver, m.index);
    if ((group === null && !m[3].startsWith("/")) || isAsked(receiver, m[4])) continue;
    routes.push({ m: m[2].toUpperCase(), p: joinUrl(group ?? "", m[3]).replace(/\{(\w+)(?::[^{}]*)?\}/g, ":$1"), line: lineAt(m.index) });
  }
  return routes;
}

// On what another call gives, a route has its handler after its path: client.R().Get("/orders") asks another service.
const isAsked = ({ calls }, hasHandler) => calls.length > 0 && (!hasHandler || calls.some((call) => ASKS.test(call.name)));

// gorilla/mux: r.HandleFunc("/orders", list).Methods("GET", http.MethodPost).
function methodsAfter(text, from) {
  const next = /\s*\.\s*(\w+)\(/y;
  for (let at = closeOf(text, from); at >= 0; at = closeOf(text, next.lastIndex)) {
    next.lastIndex = at + 1;
    const name = next.exec(text)?.[1];
    if (!name) break;
    if (name !== "Methods") continue;
    const named = all(/"(\w+)"|\bMethod([A-Z]\w+)/g, text.slice(next.lastIndex, closeOf(text, next.lastIndex))).map((m) => (m[1] ?? m[2]).toUpperCase());
    const methods = named.filter((one) => METHODS.includes(one));
    return methods.length ? methods : ["ANY"];
  }
  return ["ANY"];
}

// What a route is called on: r, or r with the calls before it, as in r.With(auth).Get("/", list).
function receiverOf(text, m) {
  const calls = [];
  let name = m[1];
  for (let at = m.index; !name && text[at - 1] === ")"; ) {
    const open = openOf(text, at - 1);
    const before = open < 0 ? "" : /[\w.]*$/.exec(text.slice(Math.max(0, open - LONGEST_NAME), open))[0];
    if (!before) break;
    const dot = before.lastIndexOf(".");
    calls.unshift({ name: before.slice(dot + 1), args: text.slice(open + 1, at - 1) });
    name = before.slice(0, Math.max(0, dot));
    at = open - before.length;
  }
  return { name, calls };
}

function pathAt(groupAt, { name, calls }, index) {
  const own = calls.filter((call) => call.name === "Group").map((call) => /^\s*"([^"]*)"/.exec(call.args)?.[1] ?? "");
  const group = groupAt(name, index);
  return own.length ? joinUrl(group ?? "", ...own) : group;
}

// Gin, Echo and Fiber: orders := r.Group("/orders"). gorilla/mux: r.PathPrefix("/orders").Subrouter(). chi: r.Route("/orders", func(r chi.Router) { … }).
// A short name is known in its own function or block only, s.api everywhere.
function groupsOf(text) {
  const starts = all(/^func\b/gm, text).map((m) => m.index);
  const functionAt = (index) => starts.findLast((start) => start <= index) ?? -1;
  const nested = all(NESTED, text).map((m) => ({ name: m[3], on: receiverOf(text, m), path: m[2] ?? "", at: m.index, from: m.index + m[0].length, to: closeOf(text, m.index + m[0].length) }));
  const endAt = (index) => Math.min(...nested.filter((one) => one.from <= index && index < one.to).map((one) => one.to));
  const grouped = all(GROUPED, text).map((m) => ({ name: m[1], on: { name: m[2], calls: [] }, path: m[3] ?? m[4], at: m.index, from: m.index, to: endAt(m.index), within: functionAt(m.index) }));
  const groups = [...nested, ...grouped].sort((a, b) => a.from - b.from);
  if (!groups.length) return () => null;
  const isKnown = (one, index) => one.within === undefined || one.name.includes(".") || one.within === -1 || one.within === functionAt(index);
  const pathOf = (name, index, depth = 0) => {
    const known = groups.filter((one) => one.name === name && isKnown(one, index));
    const group = known.findLast((one) => one.from < index && index < one.to) ?? (name.includes(".") ? known[0] : undefined);
    return group && depth < MAX_DEPTH ? joinUrl(pathAt((on, at) => pathOf(on, at, depth + 1), group.on, group.at) ?? "", group.path) : null;
  };
  return pathOf;
}

// The place of the bracket that closes the one opened before `from`.
function closeOf(text, from) {
  const piece = /`[^`]*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[([{]|[)\]}]/g;
  piece.lastIndex = from;
  for (let depth = 0, m = piece.exec(text); m; m = piece.exec(text)) {
    if ("([{".includes(m[0])) depth += 1;
    else if (")]}".includes(m[0]) && depth-- === 0) return m.index;
  }
  return -1;
}

// The place of the bracket that the one at `close` closes.
function openOf(text, close) {
  for (let at = close, depth = 0; at >= 0; at -= 1) {
    if ("\"'`".includes(text[at])) {
      do at = text.lastIndexOf(text[at], at - 1);
      while (at > 0 && text[at - 1] === "\\");
      if (at < 0) return -1;
    } else if (")]}".includes(text[at])) depth += 1;
    else if ("([{".includes(text[at]) && --depth === 0) return at;
  }
  return -1;
}
