import { all, lineFinder } from "./text.js";

// Symfony: a class's own #[Route] or @Route is the prefix of its methods' routes.
export function extractPhp(_path, text) {
  const lineAt = lineFinder(text);
  const imports = all(/^use\s+([\w\\]+)(?:\s+as\s+\w+)?\s*;/gm, text).map((m) => ({ spec: m[1], names: [m[1].split("\\").pop()] }));
  const defs = all(/^(?:final\s+|abstract\s+|readonly\s+)*(?:class|interface|trait|enum)\s+(\w+)/gm, text).map((m) => m[1]);
  const classAt = /^(?:final\s+|abstract\s+|readonly\s+)*class\s+\w+/m.exec(text)?.index ?? -1;
  const found = all(/(?:#\[Route\(|@Route\()\s*(?:path:\s*)?['"](\/?[^'"]*)['"]([^\]\n]*)/g, text).map((m) => ({
    p: m[1],
    m: /methods\s*[:=]\s*[\[{]\s*['"](\w+)['"]/.exec(m[2])?.[1]?.toUpperCase() ?? "ANY",
    isPrefix: m.index < classAt,
    line: lineAt(m.index),
  }));
  const prefix = found.find((one) => one.isPrefix)?.p ?? "";
  const routes = found.filter((one) => !one.isPrefix).map((one) => ({ m: one.m, p: `/${[prefix, one.p].join("/").split("/").filter(Boolean).join("/")}`.replace(/\{(\w+)\}/g, ":$1"), line: one.line }));
  return { imports, defs: [...new Set(defs)], routes, requests: [] };
}
