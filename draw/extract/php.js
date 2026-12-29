import { withoutPhpComments } from "./comments.js";
import { all, lineFinder, methodsIn } from "./text.js";

// Symfony: a class's own #[Route] or @Route is the prefix of its methods' routes.
export function extractPhp(_path, source) {
  const text = withoutPhpComments(source);
  const lineAt = lineFinder(text);
  const imports = all(/^use\s+([\w\\]+)(?:\s+as\s+\w+)?\s*;/gm, text).map((m) => ({ spec: m[1], names: [m[1].split("\\").pop()] }));
  for (const m of all(/^use\s+([\w\\]+\\)\s*\{([^}]*)\}\s*;/gm, text)) imports.push(...groupedUses(m[1], m[2]));
  const defs = all(/^(?:final\s+|abstract\s+|readonly\s+)*(?:class|interface|trait|enum)\s+(\w+)/gm, text).map((m) => m[1]);
  const classAt = /^(?:final\s+|abstract\s+|readonly\s+)*class\s+\w+/m.exec(text)?.index ?? -1;
  const found = all(/(?:#\[Route\(|@Route\()\s*(?:path:\s*)?['"](\/?[^'"]*)['"]([^\]\n]*)/g, text).map((m) => ({
    p: m[1],
    methods: methodsIn(m[2], "ANY"),
    isPrefix: m.index < classAt,
    line: lineAt(m.index),
  }));
  const prefix = found.find((one) => one.isPrefix)?.p ?? "";
  const routes = found.filter((one) => !one.isPrefix).flatMap((one) => one.methods.map((method) => ({ m: method, p: `/${[prefix, one.p].join("/").split("/").filter(Boolean).join("/")}`.replace(/\{(\w+)\}/g, ":$1"), line: one.line })));
  return { imports, defs: [...new Set(defs)], routes, requests: [] };
}

function groupedUses(base, group) {
  const names = group.replace(/\/\*[\s\S]*?\*\/|(?:\/\/|#).*$/gm, "").split(",").map((one) => one.trim().split(/\s+as\s+/)[0]);
  return names.filter((name) => /^[\w\\]+$/.test(name)).map((name) => ({ spec: `${base}${name}`, names: [name.split("\\").pop()] }));
}
