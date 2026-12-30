import { withoutGoComments } from "./comments.js";
import { goNames } from "./go-names.js";
import { goRoutes } from "./go-routes.js";
import { all, lineFinder, METHODS, urlOf } from "./text.js";

export function extractGo(_path, source) {
  const text = withoutGoComments(source);
  const lineAt = lineFinder(text);
  const imports = [];
  for (const m of all(/^import\s+(?:\w+\s+)?"([^"]+)"/gm, text)) imports.push({ spec: m[1], names: [] });
  for (const block of all(/^import\s*\(([\s\S]*?)\)/gm, text)) for (const m of all(/"([^"]+)"/g, block[1])) imports.push({ spec: m[1], names: [] });
  const defs = all(/^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)/gm, text).map((m) => m[1]);
  const requests = [];
  for (const m of all(/http\.(Get|Post)\(\s*"([^"]+)"/g, text)) {
    const url = urlOf(m[2]);
    if (url) requests.push({ m: m[1].toUpperCase(), ...url, line: lineAt(m.index) });
  }
  for (const m of all(/http\.NewRequest(?:WithContext)?\([^,]*?"?(\w+)"?,\s*"([^"]+)"/g, text)) {
    const url = urlOf(m[2]);
    if (url) requests.push({ m: METHODS.includes(m[1].toUpperCase()) ? m[1].toUpperCase() : "ANY", ...url, line: lineAt(m.index) });
  }
  return { imports, defs: [...new Set(defs)], routes: goRoutes(text), requests, ...goNames(text) };
}
