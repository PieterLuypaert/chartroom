import { codeOnly } from "./code-only.js";
import { all, namesWritten } from "./text.js";

// Elixir aliases a nested module's first part inside the module around it; a Phoenix `scope "/", ShopWeb do` prefixes the controllers it names.
export function extractElixir(_path, text) {
  const modules = [];
  const open = [];
  for (const m of all(/^([ \t]*)(?:defmodule|defprotocol)\s+((?:__MODULE__|[A-Z]\w*)(?:\.[A-Z]\w*)*)\s*(?:,|do\b)/gm, text)) {
    const indent = m[1].replace(/\t/g, "  ").length;
    while (open.length && open.at(-1).indent >= indent) open.pop();
    const parent = open.at(-1)?.name;
    const isSelf = m[2].startsWith("__MODULE__");
    const name = isSelf ? `${parent ?? ""}${m[2].slice("__MODULE__".length)}`.replace(/^\./, "") : parent ? `${parent}.${m[2]}` : m[2];
    open.push({ indent, name });
    modules.push({ index: m.index, name, ...(parent && !isSelf && { short: m[2].split(".")[0], parent }) });
  }
  const aliases = modules.filter((one) => one.short).map((one) => ({ short: one.short, full: `${one.parent}.${one.short}` }));
  const imports = [];
  for (const m of all(/^[ \t]*(alias|import|use|require)\s+((?:__MODULE__|[A-Z]\w*)(?:\.[A-Z]\w*)*)(?:\.\{([^}]*)\})?(?:\s*,\s*as:\s*([A-Z]\w*))?/gm, text)) {
    const around = modules.findLast((one) => one.index < m.index)?.name ?? "";
    const base = m[2].replace(/^__MODULE__/, around);
    const fulls = m[3] ? m[3].split(",").map((one) => one.trim()).filter((one) => /^[A-Z][\w.]*$/.test(one)).map((one) => `${base}.${one}`) : [base];
    for (const full of fulls) {
      const short = m[1] === "alias" ? (m[4] ?? full.split(".").pop()) : null;
      if (short) aliases.push({ short, full });
      imports.push({ spec: full, names: short ? [short] : [] });
    }
  }
  const code = codeOnly(text
    .replace(/@(?:module)?doc\s+(?:~[sS])?("""|''')[\s\S]*?\1/g, "")
    .replace(/@(?:module)?doc\s+"(?:[^"\\\n]|\\.)*"/g, "")
    .replace(/^[ \t]*(?:alias|use|require)\s.*$/gm, "")
    .replace(/^([ \t]*(?:defmodule|defprotocol)\s+)[\w.]+/gm, "$1"), "elixir");
  const names = [...new Set(modules.map((one) => one.name))];
  return {
    imports,
    defs: names,
    routes: [],
    requests: [],
    declares: names,
    aliases,
    prefixes: [...new Set(all(/\bscope\s+(?:(['"])[^'"\n]*\1\s*,\s*)?([A-Z]\w*(?:\.[A-Z]\w*)*)\s*(?:,|do\b)/g, text).map((m) => m[2]))],
    refs: namesWritten(code),
  };
}
