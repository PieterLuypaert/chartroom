import { all } from "./text.js";

const REQUIRED = String.raw`require\(\s*['"]([^'"\n]+)['"]\s*\)(?:\.([\w$]+))?`;
const IMPORTED = /(?:^|[;\n])\s*import\s+(?:type\s+)?([\w*{}\s,$]+?)\s+from\s+['"]([^'"]+)['"]/g;
const BOUND = new RegExp(String.raw`\b(?:const|let|var)\s+(?:([\w$]+)|\{([^{}]*)\})\s*=\s*${REQUIRED}`, "g");

const partsIn = (braces, as) => braces.split(",").map((part) => part.trim().replace(/^type\s+/, "").replace(/\s*=[\s\S]*$/, "").split(as)).filter((names) => names.every((name) => /^[\w$]+$/.test(name))).map(([name, local = name]) => ({ name, local }));

function partsOfImport(clause) {
  const parts = partsIn(/\{([^}]*)\}/.exec(clause)?.[1] ?? "", /\s+as\s+/);
  const [lead, whole] = [/^[\w$]+/.exec(clause)?.[0], /\*\s+as\s+([\w$]+)/.exec(clause)?.[1]];
  return [...(lead ? [{ name: "default", local: lead }] : []), ...(whole ? [{ name: "*", local: whole }] : []), ...parts];
}

// What each import brings, and what the names it brings are called here: { name, spec } is another file's name for it.
export function jsImports(text) {
  const imports = [];
  const bindings = new Map();
  const add = (spec, parts, names) => {
    for (const { name, local } of parts) bindings.set(local, { spec, name });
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
    const parts = m[1] ? [{ name: m[4] ?? "*", local: m[1] }] : partsIn(m[2], /\s*:\s*/);
    add(m[3], parts, m[1] ? [m[1]] : parts.map((one) => one.name));
    bound.add(m[3]);
  }
  for (const m of all(/\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g, text)) if (!bound.has(m[1])) add(m[1], [], []);
  return { imports, bindings };
}
