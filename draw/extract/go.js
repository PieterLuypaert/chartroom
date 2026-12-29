import { withoutGoComments } from "./comments.js";
import { goNames } from "./go-names.js";
import { all, joinUrl, lineFinder, METHODS, urlOf } from "./text.js";

export function extractGo(_path, source) {
  const text = withoutGoComments(source);
  const lineAt = lineFinder(text);
  const imports = [];
  for (const m of all(/^import\s+(?:\w+\s+)?"([^"]+)"/gm, text)) imports.push({ spec: m[1], names: [] });
  for (const block of all(/^import\s*\(([\s\S]*?)\)/gm, text)) for (const m of all(/"([^"]+)"/g, block[1])) imports.push({ spec: m[1], names: [] });
  const defs = all(/^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)/gm, text).map((m) => m[1]);
  const routes = [];
  for (const m of all(/\.(?:HandleFunc|Handle)\(\s*"(?:(GET|POST|PUT|PATCH|DELETE)\s+)?(\/[^"]*)"/g, text)) routes.push({ m: m[1] ?? "ANY", p: m[2], line: lineAt(m.index) });
  const groupAt = groupsOf(text);
  for (const m of all(/(?<![\w.])([\w.]*)\.(GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete)\(\s*"([^"]*)"/g, text)) {
    const group = groupAt(m[1], m.index);
    if (group === null && !m[3].startsWith("/")) continue;
    routes.push({ m: m[2].toUpperCase(), p: joinUrl(group ?? "", m[3]).replace(/\{(\w+)\}/g, ":$1"), line: lineAt(m.index) });
  }
  const requests = [];
  for (const m of all(/http\.(Get|Post)\(\s*"([^"]+)"/g, text)) {
    const url = urlOf(m[2]);
    if (url) requests.push({ m: m[1].toUpperCase(), ...url, line: lineAt(m.index) });
  }
  for (const m of all(/http\.NewRequest(?:WithContext)?\([^,]*?"?(\w+)"?,\s*"([^"]+)"/g, text)) {
    const url = urlOf(m[2]);
    if (url) requests.push({ m: METHODS.includes(m[1].toUpperCase()) ? m[1].toUpperCase() : "ANY", ...url, line: lineAt(m.index) });
  }
  return { imports, defs: [...new Set(defs)], routes, requests, ...goNames(text) };
}

// Gin, Echo and Fiber: orders := r.Group("/orders"). A short name is known in its own function only, s.api everywhere.
function groupsOf(text) {
  const starts = all(/^func\b/gm, text).map((m) => m.index);
  const functionAt = (index) => starts.findLast((start) => start <= index) ?? -1;
  const groups = all(/(?<![\w.])([\w.]+)\s*:?=\s*([\w.]+)\.Group\(\s*"([^"]*)"/g, text).map((m) => ({ name: m[1], on: m[2], path: m[3], at: m.index, within: functionAt(m.index) }));
  if (!groups.length) return () => null;
  const pathOf = (name, index, depth = 0) => {
    const within = functionAt(index);
    const known = groups.filter((one) => one.name === name && (name.includes(".") || one.within === within || one.within === -1));
    const group = known.findLast((one) => one.at < index) ?? (name.includes(".") ? known[0] : undefined);
    return group && depth < 10 ? joinUrl(pathOf(group.on, group.at, depth + 1) ?? "", group.path) : null;
  };
  return pathOf;
}
