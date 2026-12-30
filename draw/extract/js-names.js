import { all } from "./text.js";

const REQUIRED = String.raw`require\(\s*['"]([^'"\n]+)['"]\s*\)(?:\.([\w$]+))?`;
const END = String.raw`\s*(?:[;,\n]|$)`;
const IMPORTED = /(?:^|[;\n])\s*import\s+(?:type\s+)?([\w*{}\s,$]+?)\s+from\s+['"]([^'"]+)['"]/g;
const BOUND = new RegExp(String.raw`\b(?:const|let|var)\s+(?:([\w$]+)|\{([^{}]*)\})\s*=\s*${REQUIRED}(\s*\()?`, "g");

const partsIn = (braces, as) => braces.split(",").map((part) => part.trim().replace(/^type\s+/, "").replace(/\s*=[\s\S]*$/, "").split(as)).filter((names) => names.every((name) => /^[\w$]+$/.test(name))).map(([name, local = name]) => ({ name, local }));

function partsOfImport(clause) {
  const parts = partsIn(/\{([^}]*)\}/.exec(clause)?.[1] ?? "", /\s+as\s+/);
  const [lead, whole] = [/^[\w$]+/.exec(clause)?.[0], /\*\s+as\s+([\w$]+)/.exec(clause)?.[1]];
  return [...(lead ? [{ name: "default", local: lead }] : []), ...(whole ? [{ name: "*", local: whole }] : []), ...parts];
}

// What each import brings, and what the names it brings are called here: { name, spec } is another file's name for it.
// With isCalled it is what a call to that gives.
export function jsImports(text) {
  const imports = [];
  const bindings = new Map();
  const add = (spec, parts, names) => {
    for (const { local, ...from } of parts) bindings.set(local, { spec, ...from });
    imports.push({ spec, names });
  };
  for (const m of all(IMPORTED, text)) {
    const parts = partsOfImport(m[1]);
    add(m[2], parts, parts.filter((one) => one.name !== "*").map((one) => (one.name === "default" ? one.local : one.name)));
  }
  for (const m of all(/(?:^|[;\n])\s*import\s+['"]([^'"]+)['"]/g, text)) add(m[1], [], []);
  for (const m of all(/(?:^|[;\n])\s*export\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g, text)) add(m[1], [], []);
  const bound = new Set();
  for (const m of all(BOUND, text)) {
    const parts = m[1] ? [{ name: m[4] ?? "*", local: m[1], ...(m[5] && { isCalled: true }) }] : partsIn(m[2], /\s*:\s*/);
    add(m[3], parts, m[1] ? [m[1]] : parts.map((one) => one.name));
    bound.add(m[3]);
  }
  for (const m of all(/\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g, text)) if (!bound.has(m[1])) add(m[1], [], []);
  return { imports, bindings };
}

// What a file gives to others: a name of its own, or one it passes on from another file.
export function jsExports(text) {
  const exported = new Map();
  const passes = [];
  const set = (name, value) => exported.set(name, value);
  const required = (code) => {
    const m = new RegExp(`^${REQUIRED}$`).exec(code);
    return m ? { spec: m[1], name: m[2] ?? "*" } : /^[\w$]+$/.test(code) ? { local: code } : null;
  };
  for (const m of all(/\bexport\s*(?:type\s*)?\{([^}]*)\}(?:\s*from\s*['"]([^'"]+)['"])?/g, text)) for (const { name, local } of partsIn(m[1], /\s+as\s+/)) set(local, m[2] ? { spec: m[2], name } : { local: name });
  for (const m of all(/\bexport\s*\*\s*(?:as\s+([\w$]+)\s*)?from\s*['"]([^'"]+)['"]/g, text)) {
    if (m[1]) set(m[1], { spec: m[2], name: "*" });
    else passes.push(m[2]);
  }
  for (const m of all(new RegExp(String.raw`\b(?:export\s+default\s+|module\.exports\s*=\s*)(${REQUIRED}|[\w$]+)${END}`, "g"), text)) set("default", required(m[1]));
  for (const m of all(/\bmodule\.exports\s*=\s*\{([^{}]*)\}/g, text)) for (const part of m[1].split(",")) {
    const [name, code = name] = part.split(/:([\s\S]*)/).map((one) => one.trim());
    if (/^[\w$]+$/.test(name) && required(code)) set(name, required(code));
  }
  for (const m of all(new RegExp(String.raw`\bexports\.([\w$]+)\s*=\s*(${REQUIRED}|[\w$]+)${END}`, "g"), text)) set(m[1], required(m[2]));
  return { exported, passes };
}
