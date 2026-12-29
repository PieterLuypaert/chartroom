import { goCode } from "./comments.js";
import { all } from "./text.js";

const NAMES = String.raw`(\w+(?:\s*,\s*\w+)*)`;
const GROUP = /^(?:type|var|const)\s*\(([\s\S]*?)^\)/gm;
const FUNCTION = /^func\s+(\w+)\s*[([]/gm;
const SINGLE = new RegExp(String.raw`^(?:type|var|const)\s+${NAMES}`, "gm");
const IN_GROUP = new RegExp(String.raw`^(?:\t| {2,4})${NAMES}`, "gm");
const LOCAL = new RegExp(String.raw`^[ \t]+var\s+${NAMES}`, "gm");
const ASSIGNED = new RegExp(String.raw`(?<![\w.])${NAMES}\s*$`);
const SIGNATURE = /\bfunc\b(?:[^{}]|(?<=interface|struct)\{\})*/g;
const PARAMETERS = new RegExp(String.raw`[(,]\s*${NAMES}\s+(?:\.\.\.|[\w*\[<])`, "g");

const WRITTEN = /(?<![\w.])[A-Za-z_]\w*/g;
const IS_FIELD = /^(?:[ \t]*,[ \t]*\w+)*[ \t]+(?:\*|\[|\w)/;
const IS_KEY = /^\s*:(?!=)/;
const IN_CASE = /\bcase\s[^:\n]*$/;
const IS_METHOD = /\bfunc\s+(?:\([^)\n]*\)\s*)?$/;
const AS_TYPE = /(?:[\w)\]]\s+\*|[(,=:]\s*[*&]|[\]&]|\*\*)$/;
const NEVER = "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var any bool byte error float64 int int32 int64 string uint32 uint64 nil true false append len make err ctx ok i".split(" ");

const apart = (names) => names.split(",").map((name) => name.trim());

function declaredIn(code) {
  const grouped = all(GROUP, code).flatMap((group) => all(IN_GROUP, group[1]));
  const names = [...all(FUNCTION, code), ...all(SINGLE, code), ...grouped].flatMap((m) => apart(m[1]));
  return new Set(names.filter((name) => !["init", "main", "_"].includes(name)));
}

// A variable or a parameter hides what the package has under the same name.
function ownIn(code) {
  const own = [...all(LOCAL, code), ...all(SIGNATURE, code).flatMap((m) => all(PARAMETERS, m[0]))].map((m) => m[1]);
  for (let at = code.indexOf(":="); at >= 0; at = code.indexOf(":=", at + 2)) {
    own.push(ASSIGNED.exec(code.slice(code.lastIndexOf("\n", at) + 1, at))?.[1] ?? "");
  }
  return new Set(own.flatMap(apart));
}

function isUse(code, from, name, own) {
  const before = code.slice(Math.max(0, from - 40), from);
  const after = code.slice(from + name.length, from + name.length + 60);
  if (after.startsWith("{") || AS_TYPE.test(before)) return true;
  if (own.has(name) || IS_METHOD.test(before)) return false;
  if (IS_KEY.test(after)) return IN_CASE.test(before);
  return !(/(?:^|\n)[ \t]+$/.test(before) && IS_FIELD.test(after));
}

const withoutMethods = (body) => body.replace(/^(\s*)\w+(?=\()/gm, "$1");

export function goNames(text) {
  const whole = goCode(text);
  const code = whole.replace(/^(?:package\s.*|import\s*(?:\([\s\S]*?\)|.*))/gm, "").replace(/\binterface\s*\{[^{}]*\}/g, withoutMethods);
  const declares = declaredIn(code);
  const own = ownIn(code);
  const known = new Set([...NEVER, ...declares]);
  const refs = [];
  for (const { 0: name, index } of code.matchAll(WRITTEN)) {
    if (known.has(name) || !isUse(code, index, name, own)) continue;
    known.add(name);
    refs.push(name);
  }
  return { goPackage: /^package\s+(\w+)/m.exec(whole)?.[1] ?? "", declares: [...declares], refs };
}
