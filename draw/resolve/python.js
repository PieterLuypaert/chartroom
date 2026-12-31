import { dirOf, isTest, joinPath, push } from "./paths.js";
import { isPythonOwn, packageOf } from "./packages.js";

const partsOf = (path) => path.split("/").filter(Boolean);
const isInside = (dir, root) => !root || dir === root || dir.startsWith(`${root}/`);

function sharedParts(a, b) {
  const [one, other] = [partsOf(a), partsOf(b)];
  let shared = 0;
  while (shared < one.length && one[shared] === other[shared]) shared += 1;
  return shared;
}

// An __init__.py that nothing imports as a package is only there, and the files beside it are scripts.
function packagesUsed(python) {
  const used = new Set();
  for (const file of python) {
    for (const { spec, names } of file.imports ?? []) {
      if (spec.startsWith(".")) used.add(dirOf(file.path));
      for (const name of [...spec.split("."), ...names]) used.add(`${file.repo}|${name}`);
    }
  }
  return (dir, repo) => used.has(dir) || used.has(`${repo}|${partsOf(dir).at(-1)}`);
}

// Folders without an __init__.py that the code takes a module from by its full name, as in app.core.config. A test often does so with a script.
function foldersImported(python, partsIn, rootOf) {
  const importers = new Map();
  for (const file of python) {
    if (isTest(file)) continue;
    for (const { spec, names } of file.imports ?? []) {
      if (!spec.startsWith(".")) for (const name of [spec, ...names.map((one) => `${spec}.${one}`)]) push(importers, `${file.repo}|${name}`, dirOf(file.path));
    }
  }
  const folders = new Set();
  for (const file of python) {
    const parts = partsIn(file);
    for (let start = 0; start < parts.length - 1; start += 1) {
      const root = rootOf(file, parts, start);
      if (importers.get(`${file.repo}|${parts.slice(start).join(".")}`)?.some((dir) => isAround(dir, root))) folders.add(dirOf(file.path));
    }
  }
  return folders;
}

// Code that is run in a folder takes a file beside it by its bare name, also when the rest takes that file by its full one.
// Not when the name is a module of Python itself, or a package: the file imports it itself, or one does that has no such file near.
function outsideNames(python, paths) {
  const importers = new Map();
  for (const file of python) {
    for (const name of new Set((file.imports ?? []).map(({ spec }) => spec.split(".")[0]))) if (name) push(importers, `${file.repo}|${name}`, file);
  }
  const folders = new Set(python.map((file) => dirOf(file.path)));
  const hasOwn = (dir, name) => paths.has(joinPath(dir, `${name}.py`)) || folders.has(joinPath(dir, name)) || (dir !== "" && hasOwn(dirOf(dir), name));
  const isPackageTo = (one, name, root) => !isTest(one) && !isAround(dirOf(one.path), root) && !hasOwn(dirOf(one.path), name);
  return (name, { path, repo }, root) => isPythonOwn(name) || Boolean(importers.get(`${repo}|${name}`)?.some((one) => one.path === path || isPackageTo(one, name, root)));
}

// Every ending of a path is a name it can be imported by, from the folder that ending starts in.
export function pythonIndex(files) {
  const python = files.filter((file) => file.lang === "python");
  const paths = new Set(python.map((file) => file.path));
  const modules = new Map();
  const isUsed = packagesUsed(python);
  const partsIn = (file) => partsOf(/(^|\/)__init__\.py$/.test(file.path) ? dirOf(file.path) : file.path.replace(/\.py$/, "")).slice(partsOf(file.repo ?? "").length);
  const rootOf = (file, parts, start) => joinPath(file.repo, ...parts.slice(0, start));
  const imported = foldersImported(python, partsIn, rootOf);
  const isOutside = outsideNames(python, paths);
  const isHidden = (root, name, file) => (paths.has(joinPath(root, "__init__.py")) ? isUsed(root, file.repo) : imported.has(root) && isOutside(name, file, root));
  for (const file of python) {
    const parts = partsIn(file);
    for (let start = 0; start < parts.length; start += 1) {
      const root = rootOf(file, parts, start);
      // A script imports what is beside it by its bare name, a module in a package does not. The top of a repository is where scripts and tests run.
      if (start > 0 && parts.length - start === 1 && isHidden(root, parts[start], file)) continue;
      push(modules, `${file.repo}|${parts.slice(start).join(".")}`, { path: file.path, root });
    }
  }
  return { paths, modules };
}

// A bare name only counts in and below its own folder, or below the folder that holds its `src`.
const isAround = (dir, root) => isInside(dir, root) || (/(^|\/)src$/.test(root) && isInside(dir, dirOf(root)));
const isKnownIn = (dir, root, name) => name.includes(".") || isAround(dir, root);

function nearest(file, name, { modules }) {
  const dir = dirOf(file.path);
  let best = null;
  for (const one of modules.get(`${file.repo}|${name}`) ?? []) {
    if ((one.path === file.path && !name.includes(".")) || !isKnownIn(dir, one.root, name)) continue;
    const isAbove = isInside(dir, one.root);
    const shared = sharedParts(dir, one.root);
    if (!best || (isAbove && !best.isAbove) || (isAbove === best.isAbove && shared > best.shared)) best = { path: one.path, isAbove, shared };
  }
  return best?.path ?? null;
}

const lookUpNamed = (names, moduleOf, own) => {
  const named = names.map((name) => moduleOf(name));
  const found = named.filter(Boolean);
  if (own && (!names.length || named.some((path) => !path))) found.push(own);
  return [...new Set(found)];
};

function resolveRelative(file, spec, { paths }, names) {
  const dots = /^\.+/.exec(spec)[0].length;
  const repo = partsOf(file.repo ?? "");
  const folders = partsOf(dirOf(file.path)).slice(repo.length);
  const base = [...repo, ...folders.slice(0, Math.max(0, folders.length - (dots - 1))), ...spec.slice(dots).split(".").filter(Boolean)].join("/");
  const at = (path) => [joinPath(path, "__init__.py"), `${path}.py`].find((one) => paths.has(one)) ?? null;
  return { files: lookUpNamed(names, (name) => at(joinPath(base, name)), at(base)), pkg: null };
}

// Python: `from . import users` and `from app import users` may name a module, not only a name in the package.
export function resolvePython(file, spec, index, names) {
  if (spec.startsWith(".")) return resolveRelative(file, spec, index, names);
  const lookup = (name) => nearest(file, name, index) ?? (name.startsWith("src.") ? nearest(file, name.slice(4), index) : null);
  const parts = spec.split(".");
  const own = parts.map((_, at) => parts.slice(0, parts.length - at).join(".")).map(lookup).find(Boolean) ?? null;
  const files = lookUpNamed(names, (name) => lookup(`${spec}.${name}`), own);
  return { files, pkg: files.length ? null : packageOf(spec, "python") };
}
