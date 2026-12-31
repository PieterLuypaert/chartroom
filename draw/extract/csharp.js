import { codeOnly } from "./code-only.js";
import { all, namesWritten } from "./text.js";

// A C# file uses types by name with no import per file, so its links come from the names it writes.
const CSHARP_TYPE = /^[ \t]*(?:\[[^\]\n]*\]\s*)*(?:(?:public|internal|private|protected|static|sealed|abstract|partial|readonly|file|unsafe|new|ref)\s+)*(?:class|interface|struct|enum|record(?:\s+(?:class|struct))?|delegate\s+[\w<>?,.[\]]+)\s+([A-Za-z_]\w*)/gm;

// An attribute stands before what it marks: [Audited, Route("x")] public class. A list or an index has no name after it.
const MARKS = /(?<=(?:^|[;{}\]<(,])\s*)\[/g;
const IS_MARKED = /\s*(?:[[@]|(?!(?:when|and|or|is|as)\b)\w)/y;
const NAME_IN = /^\s*(?:\w+\s*:(?!:)\s*)?([A-Z]\w*(?:\.[A-Z]\w*)*)/;

// The names in attributes, and the code without them: [Audited] is AuditedAttribute, or Audited when there is no such class.
function attributesIn(code) {
  const names = new Set();
  let rest = "";
  let from = 0;
  for (const { index } of all(MARKS, code)) {
    if (index < from) continue;
    const parts = partsUpTo(code, index + 1);
    IS_MARKED.lastIndex = parts.end;
    if (!IS_MARKED.test(code)) continue;
    for (const at of parts.starts) {
      const m = NAME_IN.exec(code.slice(at, parts.end));
      if (!m) continue;
      names.add(`[${m[1]}]`);
      rest += code.slice(from, at + m[0].length - m[1].length);
      from = at + m[0].length;
    }
  }
  return { names: [...names], rest: rest + code.slice(from) };
}

// Where each part between two commas starts, and the end of the brackets they are in.
function partsUpTo(code, from) {
  const starts = [from];
  let depth = 0;
  for (let at = from; at < code.length; at += 1) {
    if (code[at] === "]" && !depth) return { starts, end: at + 1 };
    if (/[([{]/.test(code[at])) depth += 1;
    else if (/[)\]}]/.test(code[at])) depth -= 1;
    else if (code[at] === "," && !depth) starts.push(at + 1);
  }
  return { starts: [], end: code.length };
}

export function extractCsharp(_path, text) {
  const namespaces = all(/^[ \t]*namespace\s+([\w.]+)/gm, text).map((m) => ({ index: m.index, name: m[1] }));
  const usings = all(/^[ \t]*(global\s+)?using\s+(static\s+)?(?:(\w+)\s*=\s*)?([\w.]+)\s*;/gm, text)
    .map((m) => ({ name: m[4], ...(m[1] && { isGlobal: true }), ...(m[2] && { isStatic: true }), ...(m[3] && { alias: m[3] }) }));
  const types = all(CSHARP_TYPE, text).map((m) => ({ name: m[1], namespace: namespaces.findLast((one) => one.index < m.index)?.name ?? "" }));
  const { names, rest } = attributesIn(codeOnly(text, "csharp"));
  return {
    imports: usings.map((one) => ({ spec: one.name, names: one.alias ? [one.alias] : [] })),
    defs: [...new Set(types.map((one) => one.name))],
    routes: [],
    requests: [],
    namespaces: [...new Set(namespaces.map((one) => one.name))],
    usings,
    declares: [...new Set(types.map((one) => (one.namespace ? `${one.namespace}.${one.name}` : one.name)))],
    refs: [...names, ...namesWritten(rest)],
  };
}
