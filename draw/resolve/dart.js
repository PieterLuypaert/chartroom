import { dirOf, joinPath } from "./paths.js";
import { packageOf } from "./packages.js";

export function dartPackageOf(pubspecText, dir) {
  const name = /^name:\s*['"]?(\w+)/m.exec(pubspecText)?.[1];
  return name ? { dir, name } : null;
}

// Dart: package:<name>/<path> is <path> under the lib/ of package <name>; dart: is the SDK's own.
export function resolveDart(file, spec, paths, packages) {
  const found = (path) => ({ files: paths.has(path) ? [path] : [], pkg: null });
  if (!/^\w+:/.test(spec)) return found(joinPath(dirOf(file.path), spec));
  const named = /^package:(\w+)\/(.+)$/.exec(spec);
  const isHome = (one) => Number(!file.repo || one.dir === file.repo || one.dir.startsWith(`${file.repo}/`));
  const own = named && packages.filter((one) => one.name === named[1]).sort((a, b) => isHome(b) - isHome(a))[0];
  if (own) return found(joinPath(own.dir, "lib", named[2]));
  return { files: [], pkg: packageOf(spec, "dart") };
}
