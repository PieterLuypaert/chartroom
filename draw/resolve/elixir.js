import { lookUp } from "./paths.js";
import { packageOf } from "./packages.js";

// Elixir module names are capitalized; a function's name is lowercase.
export function elixirName(file, name, index) {
  const [first, ...rest] = name.split(".");
  const alias = (file.aliases ?? []).findLast((one) => one.short === first);
  if (alias) return lookUp(index, file, [alias.full, ...rest].join("."), [""], ".", true);
  const written = file.scoped?.get(name) ?? [""];
  return [...new Set([...written].flatMap((module) => lookUp(index, file, name, [...new Set([module, "", ...(file.prefixes ?? [])])], ".", true)))];
}

export function resolveElixir(file, spec, index, roots) {
  const files = lookUp(index, file, spec, [""], ".", true);
  if (files.length || index.index.has(`elixir|${spec}`)) return { files, pkg: null };
  return { files: [], pkg: roots.has(spec.split(".")[0]) ? null : packageOf(spec, "elixir") };
}
