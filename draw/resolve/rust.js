import { around, dirOf, joinPath } from "./paths.js";
import { packageOf } from "./packages.js";

// Cargo: a crate is used by its [lib] name, else its package name with - as _; a workspace root names none.
export function cargoCrateOf(cargoText, dir) {
  const names = {};
  let section = "";
  for (const line of cargoText.split("\n")) {
    const header = /^\s*\[\[?\s*([\w.-]+)/.exec(line);
    if (header) section = header[1];
    const name = /^\s*name\s*=\s*["']([^"']+)["']/.exec(line)?.[1];
    if (name && (section === "package" || section === "lib")) names[section] = name;
  }
  const name = names.lib ?? names.package;
  return name ? { dir, name: name.replaceAll("-", "_") } : null;
}

// Cargo: lib.rs, main.rs, build.rs and each file right in tests/, examples/, benches/ or src/bin/ are crate roots; src/a/b.rs and src/a/b/mod.rs are both a::b.
function rustModuleOf(path, crateDir, rootDirs) {
  if (/(^|\/)(lib|main|build)\.rs$/.test(path)) return { base: dirOf(path), path: [], isRoot: true };
  const own = /^(tests|examples|benches|src\/bin)\//.exec(crateDir ? path.slice(crateDir.length + 1) : path)?.[1];
  const nearest = rootDirs.filter((dir) => !dir || path.startsWith(`${dir}/`)).sort((a, b) => b.length - a.length)[0];
  const base = own ? joinPath(crateDir, own) : nearest ?? dirOf(path);
  if (dirOf(path) === base && own) return { base, path: [], isRoot: true };
  const segments = path.slice(base ? base.length + 1 : 0).replace(/\.rs$/, "").split("/");
  return { base, path: segments.at(-1) === "mod" ? segments.slice(0, -1) : segments, isRoot: false };
}

// Rust 2018: a first name may be a module declared in the file itself (`mod scan; use scan::Progress;`).
export function resolveRust(file, spec, { paths, crates, rootDirs }) {
  const crate = around(crates, file.path)[0];
  const here = rustModuleOf(file.path, crate?.dir ?? "", rootDirs);
  const segments = spec.replace(/^::/, "").split("::").filter((one) => one && one !== "*");
  const moduleFile = (base, path, least = 1) => {
    for (let end = path.length; end >= least; end -= 1) {
      const at = joinPath(base, ...path.slice(0, end));
      if (paths.has(`${at}.rs`)) return `${at}.rs`;
      if (paths.has(`${at}/mod.rs`)) return `${at}/mod.rs`;
    }
    return null;
  };
  const library = (base) => [joinPath(base, "lib.rs"), joinPath(base, "main.rs")].find((one) => paths.has(one)) ?? null;
  const ownRoot = here.isRoot ? file.path : library(here.base);
  const into = (base, path, root) => ({ files: [moduleFile(base, path) ?? root].filter(Boolean), pkg: null });
  let up = 0;
  while (segments[up] === "super") up += 1;
  const [first, ...rest] = segments;
  if (first === "crate") return into(here.base, rest, ownRoot);
  if (first === "self") return into(here.base, [...here.path, ...rest], file.path);
  if (up) return into(here.base, [...here.path.slice(0, Math.max(0, here.path.length - up)), ...segments.slice(up)], ownRoot);
  const named = crates.find((one) => one.name === first);
  if (named) return into(joinPath(named.dir, "src"), rest, library(joinPath(named.dir, "src")));
  const inside = moduleFile(here.base, [...here.path, ...segments], here.path.length + 1);
  if (inside) return { files: [inside], pkg: null };
  return { files: [], pkg: packageOf(spec, "rust") };
}
