import { joinPath } from "./paths.js";
import { packageOf } from "./packages.js";

export function resolvePhp(spec, paths, roots) {
  for (const root of roots) {
    if (!spec.startsWith(root.prefix)) continue;
    const path = joinPath(root.target, `${spec.slice(root.prefix.length).split("\\").join("/")}.php`);
    if (paths.has(path)) return { files: [path], pkg: null };
  }
  return { files: [], pkg: packageOf(spec, "php") };
}

export function psr4Of(composerText, dir) {
  let composer;
  try {
    composer = JSON.parse(composerText);
  } catch (error) {
    console.log(`chartroom: the composer.json in ${dir || "the project's folder"} was left out: ${error.message}`);
    return [];
  }
  const roots = { ...composer?.autoload?.["psr-4"], ...composer?.["autoload-dev"]?.["psr-4"] };
  return Object.entries(roots).flatMap(([prefix, targets]) => [targets].flat().map((target) => ({ dir, prefix, target: joinPath(dir, target) })));
}
