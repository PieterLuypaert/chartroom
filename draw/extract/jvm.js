import { codeOnly } from "./code-only.js";
import { all, namesWritten } from "./text.js";

// A Kotlin file's package need not match its folder.
const JVM_NAME = /(?<![\w.:$])(?:[a-z]\w*\.)*[A-Z]\w*(?:\.[A-Z]\w*)*/g;
const ANNOTATIONS = String.raw`(?:@[\w.:]+(?:\([^)\n]*\))?\s+)*`;
const JAVA_TYPE = new RegExp(String.raw`^${ANNOTATIONS}(?:(?:public|abstract|final|sealed|non-sealed|strictfp)\s+)*(?:class|interface|enum|record|@interface)\s+(\w+)`, "gm");
const KOTLIN_LEAD = String.raw`^${ANNOTATIONS}(?:(?:public|internal|protected|open|abstract|sealed|data|enum|annotation|inner|value|inline|suspend|operator|infix|tailrec|external|expect|actual|const|lateinit)\s+)*`;
const KOTLIN_TYPE_PARAMS = String.raw`(?:<(?:[^<>]|<[^<>]*>)*>\s*)?`;
const KOTLIN_TYPE = new RegExp(String.raw`${KOTLIN_LEAD}(?:class|interface|object|fun\s+interface)\s+(\w+)`, "gm");
const KOTLIN_FUN = new RegExp(String.raw`${KOTLIN_LEAD}fun\s+(?!interface\b)${KOTLIN_TYPE_PARAMS}(?:[^(=\n]*\.)?(\w+)\s*\(`, "gm");
const KOTLIN_VALUE = new RegExp(String.raw`${KOTLIN_LEAD}(?:val|var)\s+${KOTLIN_TYPE_PARAMS}(?:[^=:\n]*\.)?(\w+)\s*[:=]`, "gm");

export function extractJvm(path, text) {
  if (!/\.(java|kts?)$/.test(path)) return { imports: [], defs: [], routes: [], requests: [] };
  const namespace = /^[ \t]*package\s+([\w.]+)/m.exec(text)?.[1] ?? "";
  const imports = all(/^[ \t]*import\s+(?:static\s+)?(\w+(?:\.\w+)*(?:\.\*)?)/gm, text).map((m) => ({ spec: m[1], names: m[1].endsWith(".*") ? [] : [m[1].split(".").pop()] }));
  const defs = path.endsWith(".java")
    ? all(JAVA_TYPE, text).map((m) => m[1])
    : [KOTLIN_TYPE, KOTLIN_FUN, KOTLIN_VALUE].flatMap((pattern) => all(pattern, text)).sort((a, b) => a.index - b.index).map((m) => m[1]);
  return { imports, defs: [...new Set(defs)], routes: [], requests: [], namespace, refs: namesWritten(codeOnly(text, path.endsWith(".java") ? "java" : "kotlin"), JVM_NAME) };
}
