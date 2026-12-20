import { lookUp, push } from "./paths.js";
import { packageOf } from "./packages.js";

export function jvmIndex(files) {
  const names = new Map();
  const packages = new Map();
  const roots = new Set();
  for (const file of files) {
    if (file.lang !== "jvm" || !file.namespace) continue;
    const stem = file.path.slice(file.path.lastIndexOf("/") + 1).replace(/\.\w+$/, "");
    for (const name of [stem, ...file.defs]) if (!names.has(`${file.namespace}.${name}`)) names.set(`${file.namespace}.${name}`, file.path);
    push(packages, file.namespace, file.path);
    roots.add(file.namespace.split(".").slice(0, 3).join("."));
  }
  return { names, packages, roots: [...roots] };
}

export const jvmTypesOf = (file) => (file.lang === "jvm" ? (file.defs ?? []).filter((name) => /^[A-Z]/.test(name)).map((name) => (file.namespace ? `${file.namespace}.${name}` : name)) : []);

// Java: a single-type import wins over the file's own package, which wins over wildcard imports.
export function jvmName(file, name, index) {
  const first = name.split(".")[0];
  if ((file.imports ?? []).some((one) => !one.spec.endsWith(".*") && one.spec.split(".").pop() === first)) return [];
  return lookUp(index, file, name, [...(file.namespace ? [file.namespace] : []), ...wildcardsOf(file), ""], ".");
}

const wildcardsOf = (file) => (file.imports ?? []).filter((one) => one.spec.endsWith(".*")).map((one) => one.spec.slice(0, -2));

// A Kotlin wildcard import may be only for a package's top-level functions.
export function resolveJvm(file, spec, { names, packages, roots }, index) {
  const name = spec.replace(/\.\*$/, "");
  if (name !== spec && packages.has(name)) {
    const inPackage = packages.get(name);
    const isUsed = (file.refs ?? []).some((ref) => jvmName(file, ref, index).some((path) => inPackage.includes(path)));
    return { files: isUsed ? [] : inPackage, pkg: null };
  }
  const parts = name.split(".");
  for (let end = parts.length; end > 1; end -= 1) {
    if (end < parts.length && !/^[A-Z]/.test(parts[end - 1])) break;
    const found = names.get(parts.slice(0, end).join("."));
    if (found) return { files: [found], pkg: null };
  }
  const isOwn = roots.some((root) => name === root || name.startsWith(`${root}.`));
  return { files: [], pkg: isOwn ? null : packageOf(spec, "jvm") };
}
