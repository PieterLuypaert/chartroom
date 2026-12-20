import { all } from "./text.js";

// Dart: `part of` names the library, not a file; Dart allows no top-level statements, so an unindented line with a name and parameters is a function.
const DART_TYPE = /^(?:@[\w.]+(?:\([^)\n]*\))?\s+)*(?:(?:abstract|sealed|base|final|interface|mixin)\s+)*(?:class|mixin|enum|typedef|extension(?:\s+type)?)\s+(?!on\b)([A-Za-z]\w*)/gm;
const DART_FUNCTION = /^(?!(?:import|export|part|library|class|mixin|enum|typedef|extension|abstract|sealed|base|final|interface|const|var|late|return|if|for|while|switch)\b)(?=[A-Za-z_])([^\n(=;{}"'/]*)\(/gm;

export function extractDart(_path, text) {
  const imports = all(/^[ \t]*(?:import|export|part)\s+(['"])([^'"]+)\1([^;]*);/gm, text).map((m) => ({ spec: m[2], names: /\bshow\s+([\w\s,]+)/.exec(m[3])?.[1].split(",").map((name) => name.trim()).filter(Boolean) ?? [] }));
  const types = all(DART_TYPE, text).map((m) => ({ index: m.index, name: m[1] }));
  const functions = all(DART_FUNCTION, text).map((m) => ({ index: m.index, name: dartFunctionName(m[1]) })).filter((one) => one.name);
  const defs = [...types, ...functions].sort((a, b) => a.index - b.index).map((one) => one.name);
  return { imports, defs: [...new Set(defs)], routes: [], requests: [] };
}

function dartFunctionName(head) {
  let rest = head.trimEnd();
  if (rest.endsWith(">")) {
    let depth = 0;
    let at = rest.length - 1;
    for (; at >= 0; at -= 1) {
      depth += rest[at] === ">" ? 1 : rest[at] === "<" ? -1 : 0;
      if (depth === 0) break;
    }
    rest = rest.slice(0, Math.max(at, 0)).trimEnd();
  }
  const cut = Math.max(rest.lastIndexOf(" "), rest.lastIndexOf("\t"));
  const name = rest.slice(cut + 1);
  return /^[A-Za-z]\w*$/.test(name) && /^[\w<>?,.[\] \t]*$/.test(rest.slice(0, cut + 1)) ? name : null;
}
