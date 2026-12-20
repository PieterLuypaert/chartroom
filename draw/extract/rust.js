import { all } from "./text.js";

// Rust: a `use super::*` in an inline `mod tests { }` means the file itself, not the module above it.
const RUST_LEAD = String.raw`^(?:#\[[^\]\n]*\]\s*)*(?:pub(?:\([^)]*\))?\s+)?`;
const RUST_ITEM = new RegExp(String.raw`^(?:#\[[^\]\n]*\]\s*)*pub(?:\([^)]*\))?\s+(?:(?:async|const|unsafe|extern\s+"[^"]*")\s+)*(?:fn|struct|enum|trait|type|const|static|mod|union)\s+(\w+)`, "gm");

export function extractRust(_path, text) {
  const found = [
    ...all(new RegExp(String.raw`${RUST_LEAD}mod\s+(\w+)\s*;`, "gm"), text).map((m) => ({ index: m.index, paths: [`self::${m[1]}`] })),
    ...all(new RegExp(String.raw`${RUST_LEAD}use\s+([^;]+);`, "gm"), text).filter((m) => isUseTree(m[1])).map((m) => ({ index: m.index, paths: usePaths(m[1]) })),
    ...all(new RegExp(String.raw`${RUST_LEAD}extern\s+crate\s+(\w+)`, "gm"), text).map((m) => ({ index: m.index, paths: [m[1]] })),
  ].sort((a, b) => a.index - b.index);
  const imports = found.flatMap((one) => one.paths).map((spec) => ({ spec, names: spec.endsWith("::*") ? [] : [spec.split("::").pop()] }));
  return { imports, defs: [...new Set(all(RUST_ITEM, text).map((m) => m[1]))], routes: [], requests: [] };
}

const isUseTree = (tree) => /^[\w:{},*\s]+$/.test(tree) && !/\w\s+\w/.test(tree.replace(/\s+as\s+\w+/g, ""));

// Rust: `a::{b, c::{self, d}} as e` names a::b, a::c and a::c::d.
function usePaths(tree) {
  const plain = tree.replace(/\s+as\s+\w+/g, "").replace(/\s+/g, "").replace(/^::/, "");
  const open = plain.indexOf("{");
  if (open < 0) return plain ? [plain] : [];
  const prefix = plain.slice(0, open);
  const parts = [];
  let depth = 0;
  let start = open + 1;
  for (let i = start; i < plain.lastIndexOf("}"); i += 1) {
    if (plain[i] === "{") depth += 1;
    else if (plain[i] === "}") depth -= 1;
    else if (plain[i] === "," && depth === 0) {
      parts.push(plain.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(plain.slice(start, plain.lastIndexOf("}")));
  return parts.flatMap(usePaths).map((path) => (path === "self" ? prefix.replace(/::$/, "") : `${prefix}${path}`)).filter(Boolean);
}
