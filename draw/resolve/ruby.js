import { dirOf, joinPath, lookUp } from "./paths.js";
import { packageOf } from "./packages.js";

// RSpec and Minitest put spec/ and test/ on the load path. Rails autoloads by name: each folder under app/ (and its concerns/) and lib/ is a root, and a path below it camelized is the constant it defines.
export function rubyIndex(files) {
  const required = new Map();
  const apps = [];
  for (const file of files) {
    if (file.lang !== "ruby") continue;
    if (/(^|\/)config\/application\.rb$/.test(file.path)) apps.push(dirOf(dirOf(file.path)));
    const parts = (file.repo ? file.path.slice(file.repo.length + 1) : file.path).replace(/\.rb$/, "").split("/");
    parts.forEach((part, at) => {
      const key = `${file.repo}|${parts.slice(at + 1).join("/")}`;
      if (["lib", "spec", "test"].includes(part) && at < parts.length - 1 && !required.has(key)) required.set(key, file.path);
    });
  }
  apps.sort((a, b) => b.length - a.length);
  const appAt = (path) => apps.find((dir) => !dir || path.startsWith(`${dir}/`)) ?? null;
  const appOf = (file) => appAt(file.path);
  const loadedAs = (file) => {
    if (file.lang !== "ruby") return [];
    const app = appOf(file);
    if (app === null) return [];
    const below = /^(?:app\/[^/]+\/(?:concerns\/)?|lib\/)(.+)\.rb$/.exec(app ? file.path.slice(app.length + 1) : file.path)?.[1];
    return below ? [below.split("/").map((part) => part.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("")).join("::")] : [];
  };
  // A Rails app loads its own classes, so these come before another app's of the same name.
  const spacesOf = (file) => (appOf(file) === null ? ["ruby"] : [`ruby@${appOf(file)}`, "ruby"]);
  return { required, appOf, loadedAs, spacesOf, groups: { groupOf: appAt } };
}

export function rubyName(file, name, index, { appOf }) {
  if (appOf(file) === null) return [];
  return name.startsWith("::") ? lookUp(index, file, name.slice(2), [""], "::") : lookUp(index, file, name, [...(file.opens ?? []), ""], "::");
}

// Ruby: require_relative resolves from the file's own folder.
export function resolveRuby(file, spec, paths, { required }) {
  if (spec.startsWith(".")) {
    const path = joinPath(dirOf(file.path), spec.endsWith(".rb") ? spec : `${spec}.rb`);
    return { files: paths.has(path) ? [path] : [], pkg: null };
  }
  const found = required.get(`${file.repo}|${spec.replace(/\.rb$/, "")}`);
  return found ? { files: [found], pkg: null } : { files: [], pkg: packageOf(spec, "ruby") };
}
