import { codeOnly } from "./code-only.js";
import { all, namesWritten } from "./text.js";

// Swift: a file sees its own module's types and those of modules it imports; `extension Order` uses Order, it does not define it.
const SWIFT_DEF = /^(?:@\w+(?:\([^)\n]*\))?\s+)*((?:(?:public|package|internal|private|fileprivate|open|final|indirect|nonisolated|distributed)\s+)*)(?:class|struct|enum|protocol|actor|typealias|func)\s+([A-Za-z_]\w*)/gm;

export function extractSwift(_path, text) {
  const imports = all(/^[ \t]*(?:@testable\s+)?(?:@_exported\s+)?import\s+(?:(?:struct|class|enum|protocol|typealias|func|let|var)\s+)?([A-Za-z_]\w*)/gm, text).map((m) => ({ spec: m[1], names: [] }));
  const found = all(SWIFT_DEF, text);
  const defs = [...new Set(found.map((m) => m[2]))];
  const types = [...new Set(found.filter((m) => !/\b(?:private|fileprivate)\b/.test(m[1])).map((m) => m[2]))];
  return { imports, defs, routes: [], requests: [], types, refs: namesWritten(codeOnly(text, "swift")) };
}
