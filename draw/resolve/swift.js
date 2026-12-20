import { dirOf, lookUp } from "./paths.js";
import { packageOf } from "./packages.js";

// SwiftPM: each folder right under Sources/ and Tests/ is a module named after it; an Xcode app is one module.
export function swiftModules(files) {
  const packages = files.filter((file) => file.lang === "swift" && /(^|\/)Package\.swift$/.test(file.path)).map((file) => dirOf(file.path)).sort((a, b) => b.length - a.length);
  const names = new Set();
  const moduleOf = new Map();
  for (const file of files) {
    if (file.lang !== "swift") continue;
    const dir = packages.find((one) => !one || file.path.startsWith(`${one}/`));
    const below = dir === undefined ? null : /^(?:Sources|Tests)\/([^/]+)\//.exec(dir ? file.path.slice(dir.length + 1) : file.path)?.[1];
    if (below) names.add(below);
    moduleOf.set(file.path, below ?? `repo:${file.repo}`);
  }
  const typesOf = (file) => (file.lang === "swift" ? (file.types ?? []).map((name) => `${moduleOf.get(file.path)}.${name}`) : []);
  return { names, moduleOf, typesOf };
}

export function swiftName(file, name, index, { names, moduleOf }) {
  const imported = (file.imports ?? []).map((one) => one.spec).filter((spec) => names.has(spec));
  return lookUp(index, file, name, [moduleOf.get(file.path), ...imported, ""], ".");
}

export function resolveSwift(spec, { names }) {
  return { files: [], pkg: names.has(spec) ? null : packageOf(spec, "swift") };
}
