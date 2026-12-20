import { joinPath } from "./paths.js";
import { packageOf } from "./packages.js";

export function goModuleOf(goModText, dir) {
  const module = /^module\s+(\S+)/m.exec(goModText)?.[1];
  return module ? { dir, module } : null;
}

export function resolveGo(spec, goDirs, found) {
  const module = found?.module;
  if (module && (spec === module || spec.startsWith(`${module}/`))) {
    const dir = joinPath(found.dir, spec.slice(module.length + 1));
    return { files: goDirs.get(dir) ?? [], pkg: null };
  }
  return { files: [], pkg: packageOf(spec, "go") };
}
