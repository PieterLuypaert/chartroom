import { dirOf, joinPath, push } from "./paths.js";
import { packageOf } from "./packages.js";

const REPLACED = /^(?:replace\s+|[ \t]+)(\S+)(?:\s+v\S+)?\s+=>\s+(\.\.?\/\S*)/gm;

// A replace gives a folder the name it is imported by, whatever the go.mod there says.
export function goModulesOf(goModText, dir) {
  const module = /^module\s+(\S+)/m.exec(goModText)?.[1];
  if (!module) return [];
  return [{ dir, module }, ...[...goModText.matchAll(REPLACED)].map((m) => ({ dir: joinPath(dir, m[2]), module: m[1], replacedIn: dir }))];
}

const isIn = (path, dir) => !dir || path.startsWith(`${dir}/`);

function moduleOf(file, spec, modules) {
  const known = modules.filter((one) => (spec === one.module || spec.startsWith(`${one.module}/`)) && (one.replacedIn === undefined || isIn(file.path, one.replacedIn)));
  const nearness = (one) => (one.replacedIn !== undefined ? Infinity : isIn(file.path, one.dir) ? one.dir.length + 1 : 0);
  return known.reduce((best, one) => (!best || one.module.length > best.module.length || (one.module.length === best.module.length && nearness(one) > nearness(best)) ? one : best), null);
}

export function resolveGo(file, spec, goDirs, modules) {
  const found = moduleOf(file, spec, modules);
  const files = found && goDirs.get(joinPath(found.dir, spec.slice(found.module.length + 1)));
  const isOutside = !found || (!files && found.replacedIn !== undefined);
  return { files: files ?? [], pkg: isOutside ? packageOf(spec, "go") : null };
}

const isTest = (path) => path.endsWith("_test.go");

// Files of one folder and package see what the others declare. What a test declares is for tests alone.
export function goPackages(files) {
  const packages = new Map();
  for (const file of files) {
    if (file.lang !== "go") continue;
    const key = `${dirOf(file.path)} ${file.goPackage}`;
    if (!packages.has(key)) packages.set(key, new Map());
    for (const name of file.declares ?? []) push(packages.get(key), name, file.path);
  }
  return packages;
}

export function goName(file, name, packages) {
  const paths = packages.get(`${dirOf(file.path)} ${file.goPackage}`)?.get(name) ?? [];
  return paths.filter((path) => path !== file.path && (isTest(file.path) || !isTest(path)));
}
