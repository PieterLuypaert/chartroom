import { codeOnly } from "./code-only.js";
import { camelize, singularOf } from "./inflect.js";
import { railsRoutesOf } from "./rails-routes.js";
import { all, lineFinder, namesWritten } from "./text.js";

// ::Order is the class at the top, whatever the module around it holds.
const NAME = /(?<![\w.:$])(?:::)?[A-Z]\w*(?:(?:\.|::)[A-Z]\w*)*/g;

export function extractRuby(path, text) {
  const imports = [];
  for (const m of all(/^[ \t]*require(_relative)?\s*(?:\(\s*)?['"]([^'"]+)['"]/gm, text)) imports.push({ spec: m[1] && !m[2].startsWith(".") ? `./${m[2]}` : m[2], names: [] });
  const open = [];
  const opened = [];
  for (const m of all(/^([ \t]*)(?:class|module)\s+(::)?([A-Z][\w]*(?:::[A-Z]\w*)*)/gm, text)) {
    const indent = m[1].replace(/\t/g, "  ").length;
    while (open.length && open.at(-1).indent >= indent) open.pop();
    const name = m[2] || !open.length ? m[3] : `${open.at(-1).name}::${m[3]}`;
    open.push({ indent, name });
    opened.push(name);
  }
  const names = [...new Set(opened)];
  const lineAt = lineFinder(text);
  const routing = /(^|\/)config\/routes(\.rb$|\/)/.test(path) ? railsRoutesOf(text, !/(^|\/)config\/routes\.rb$/.test(path)) : null;
  return {
    imports,
    defs: names,
    routes: routing?.routes ?? [],
    requests: [],
    ...(routing?.draws.length && { draws: routing.draws }),
    ...(routing?.concerns.size && { concerns: routing.concerns }),
    ...(/_controller\.rb$/.test(path) && { actions: all(/^[ \t]*def\s+(\w+[?!]?)/gm, text).map((m) => ({ name: m[1], line: lineAt(m.index) })) }),
    declares: names,
    opens: [...names].sort((a, b) => b.split("::").length - a.split("::").length),
    // Ruby: reopening a class or module is no use of it; its superclass after < still is.
    refs: [...new Set([...classesNamed(text), ...namesWritten(codeOnly(text, "ruby").replace(/^([ \t]*(?:class|module)\s+)(?:::)?[A-Z][\w:]*/gm, "$1"), NAME), ...associationsOf(text)])],
  };
}

// Rails: an association names `class_name:` or its symbol camelized, singularized for has_many and has_and_belongs_to_many; a polymorphic one names no class.
const ASSOCIATION = /^[ \t]*(has_many|has_one|belongs_to|has_and_belongs_to_many)\s*(?:\(\s*)?:(\w+)([^\n]*)/gm;
// An option may stand on a line below, and a factory has class: "User".
const CLASS_NAMED = /(?:\bclass(?:_name)?:|:class(?:_name)?\s*=>)\s*['"]((?:::)?[A-Z][\w:]*)['"]/g;
const classesNamed = (text) => all(CLASS_NAMED, text.replace(/^[ \t]*#.*$/gm, "")).map((m) => m[1]);

function associationsOf(text) {
  const classes = [];
  for (const m of all(ASSOCIATION, text)) {
    if (/\bpolymorphic:\s*true\b|:polymorphic\s*=>\s*true\b/.test(m[3])) continue;
    const named = /(?:\bclass_name:|:class_name\s*=>)\s*['"]((?:::)?[A-Z][\w:]*)['"]/.exec(m[3])?.[1];
    const isPlural = m[1] === "has_many" || m[1] === "has_and_belongs_to_many";
    classes.push(named ?? camelize(isPlural ? singularOf(m[2]) : m[2]));
  }
  return classes;
}
