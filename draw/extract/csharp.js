import { codeOnly } from "./code-only.js";
import { all, namesWritten } from "./text.js";

// A C# file uses types by name with no import per file, so its links come from the names it writes.
const CSHARP_TYPE = /^[ \t]*(?:\[[^\]\n]*\]\s*)*(?:(?:public|internal|private|protected|static|sealed|abstract|partial|readonly|file|unsafe|new|ref)\s+)*(?:class|interface|struct|enum|record(?:\s+(?:class|struct))?|delegate\s+[\w<>?,.[\]]+)\s+([A-Za-z_]\w*)/gm;

export function extractCsharp(_path, text) {
  const namespaces = all(/^[ \t]*namespace\s+([\w.]+)/gm, text).map((m) => ({ index: m.index, name: m[1] }));
  const usings = all(/^[ \t]*(global\s+)?using\s+(static\s+)?(?:(\w+)\s*=\s*)?([\w.]+)\s*;/gm, text)
    .map((m) => ({ name: m[4], ...(m[1] && { isGlobal: true }), ...(m[2] && { isStatic: true }), ...(m[3] && { alias: m[3] }) }));
  const types = all(CSHARP_TYPE, text).map((m) => ({ name: m[1], namespace: namespaces.findLast((one) => one.index < m.index)?.name ?? "" }));
  return {
    imports: usings.map((one) => ({ spec: one.name, names: one.alias ? [one.alias] : [] })),
    defs: [...new Set(types.map((one) => one.name))],
    routes: [],
    requests: [],
    namespaces: [...new Set(namespaces.map((one) => one.name))],
    usings,
    declares: [...new Set(types.map((one) => (one.namespace ? `${one.namespace}.${one.name}` : one.name)))],
    refs: namesWritten(codeOnly(text, "csharp")),
  };
}
