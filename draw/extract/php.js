import { argumentsAfter } from "./address.js";
import { phpCode, withoutPhpComments } from "./comments.js";
import { all, joinUrl, lineFinder, methodsIn } from "./text.js";

// Symfony: a class's own #[Route] or @Route is the prefix of its methods' routes.
export function extractPhp(_path, source) {
  const text = withoutPhpComments(source);
  const lineAt = lineFinder(text);
  const used = all(/^use\s+([\w\\]+)(?:\s+as\s+(\w+))?\s*;/gm, text).map((m) => ({ spec: m[1], as: m[2] }));
  for (const m of all(/^use\s+([\w\\]+\\)\s*\{([^}]*)\}\s*;/gm, text)) used.push(...groupedUses(m[1], m[2]));
  const imports = used.map(({ spec }) => ({ spec, names: [lastOf(spec)] }));
  const defs = all(/^(?:final\s+|abstract\s+|readonly\s+)*(?:class|interface|trait|enum)\s+(\w+)/gm, text).map((m) => m[1]);
  const classAt = /^(?:final\s+|abstract\s+|readonly\s+)*class\s+\w+/m.exec(text)?.index ?? -1;
  const found = all(/(?:#\[Route\(|@Route\()\s*(?:path:\s*)?['"](\/?[^'"]*)['"]/g, text).map((m) => ({
    p: m[1],
    methods: methodsIn(argumentsAfter(text, m.index + m[0].length)?.outer ?? "", "ANY"),
    isPrefix: m.index < classAt,
    line: lineAt(m.index),
  }));
  const prefix = found.find((one) => one.isPrefix)?.p ?? "";
  const routes = found.filter((one) => !one.isPrefix).flatMap((one) => one.methods.map((method) => ({ m: method, p: joinUrl(prefix, one.p).replace(/\{(\w+)\}/g, ":$1"), line: one.line })));
  const namespace = /^\s*(?:<\?php\s+)?namespace\s+([\w\\]+)/m.exec(text)?.[1] ?? "";
  return {
    imports, defs: [...new Set(defs)], routes, requests: [], namespace, uses: new Map(used.map(({ spec, as }) => [as ?? lastOf(spec), spec])),
    declares: [...new Set(defs)].map((name) => (namespace ? `${namespace}\\${name}` : name)), refs: classesNamed(text),
  };
}

const lastOf = (spec) => spec.split("\\").pop();
// What follows $, ->, :: or function has another's name, and so has a case of an enum.
const NAMED = /(?:(\$|->|::|\b(?:function|const)\s+&?|\bcase\s+(?=\w+\s*[;=]))\s*|(?<![\w\\]))(\\?(?:\w+\\)*[A-Z]\w*)/g;

function classesNamed(text) {
  const code = phpCode(text).replace(/^(?:use|namespace)\s[^;{]*(?:\{[^}]*\})?\s*;/gm, "");
  return [...new Set(all(NAMED, code).filter((m) => !m[1]).map((m) => m[2]))];
}

function groupedUses(base, group) {
  const names = group.replace(/\/\*[\s\S]*?\*\/|(?:\/\/|#).*$/gm, "").split(",").map((one) => one.trim().split(/\s+as\s+/));
  return names.filter(([name]) => /^[\w\\]+$/.test(name)).map(([name, as]) => ({ spec: `${base}${name}`, as }));
}
