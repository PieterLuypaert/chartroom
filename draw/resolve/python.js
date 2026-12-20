import { dirOf } from "./paths.js";
import { packageOf } from "./packages.js";

// Python puts a script's own folder (no __init__.py) on sys.path, so its modules import by their bare name.
export function pythonIndex(files) {
  const modules = new Map();
  const packages = new Set(files.filter((file) => file.path.endsWith("/__init__.py")).map((file) => dirOf(file.path)));
  for (const file of files) {
    if (file.lang !== "python") continue;
    const inRepo = file.repo ? file.path.slice(file.repo.length + 1) : file.path;
    const parts = inRepo.replace(/\.py$/, "").replace(/\/__init__$/, "").split("/");
    const isTop = !packages.has(dirOf(file.path));
    for (let start = 0; start < parts.length; start += 1) {
      if (parts.length - start < 2 && !(isTop && start === parts.length - 1)) continue;
      const key = `${file.repo}|${parts.slice(start).join(".")}`;
      if (!modules.has(key)) modules.set(key, file.path);
    }
  }
  return modules;
}

// Python: `from . import users` may name a module, not only a name in the package.
export function resolvePython(file, spec, modules, names) {
  const lookup = (name) => modules.get(`${file.repo}|${name}`) ?? modules.get(`${file.repo}|${name.replace(/^src\./, "")}`);
  if (spec.startsWith(".")) {
    const dots = /^\.+/.exec(spec)[0].length;
    const inRepo = file.repo ? file.path.slice(file.repo.length + 1) : file.path;
    const folders = dirOf(inRepo).split("/").filter(Boolean);
    const name = [...folders.slice(0, Math.max(0, folders.length - (dots - 1))), ...spec.slice(dots).split(".").filter(Boolean)].join(".");
    const named = names.map((one) => lookup(name ? `${name}.${one}` : one)).filter(Boolean);
    const found = named.length ? named : [lookup(name)].filter(Boolean);
    return { files: [...new Set(found)], pkg: null };
  }
  const parts = spec.split(".");
  for (let end = parts.length; end > 0; end -= 1) {
    const found = lookup(parts.slice(0, end).join("."));
    if (found) return { files: [found], pkg: null };
  }
  return { files: [], pkg: packageOf(spec, "python") };
}
