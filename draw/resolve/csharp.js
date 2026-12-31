import { around, dirOf, joinPath, lookUp, push } from "./paths.js";
import { packageOf } from "./packages.js";

// C# global usings apply to every file of their .csproj.
export function csharpScopes(files, csprojs) {
  const own = new Set();
  const globals = new Map();
  const groupOf = (file) => around(csprojs, file.path)[0]?.dir ?? `repo:${file.repo}`;
  for (const project of csprojs) globals.set(project.dir, [...project.usings]);
  for (const file of files) {
    if (file.lang !== "csharp") continue;
    for (const name of file.namespaces ?? []) own.add(name);
    for (const using of file.usings ?? []) if (using.isGlobal && !using.alias) push(globals, groupOf(file), using.name);
  }
  const groups = new Map(files.filter((file) => file.lang === "csharp").map((file) => [file.path, groupOf(file)]));
  return { own: [...own], globals, groupOf, scopesOf: new Map(), groups: { groupOf: (path) => groups.get(path), usedBy: projectsUsed(csprojs) } };
}

// A project sees what the projects it references see too.
function projectsUsed(csprojs) {
  const byDir = new Map(csprojs.map((one) => [one.dir, one]));
  const known = new Map();
  return (dir) => {
    if (!known.has(dir)) {
      const used = new Set(byDir.get(dir)?.uses);
      for (const one of used) for (const next of byDir.get(one)?.uses ?? []) used.add(next);
      known.set(dir, used);
    }
    return known.get(dir);
  };
}

// C# looks a name up in its namespace and those around it, then its usings, then global usings, then the global namespace.
function csharpScopesOf(file, { globals, groupOf, scopesOf }) {
  if (scopesOf.has(file.path)) return scopesOf.get(file.path);
  const scopes = [];
  for (const name of file.namespaces ?? []) {
    const parts = name.split(".");
    for (let end = parts.length; end > 0; end -= 1) scopes.push(parts.slice(0, end).join("."));
  }
  for (const using of file.usings ?? []) if (!using.alias) scopes.push(using.name);
  scopes.push(...(globals.get(groupOf(file)) ?? []), "");
  scopesOf.set(file.path, [...new Set(scopes)]);
  return scopesOf.get(file.path);
}

export function csharpName(file, name, index, scopes) {
  const attribute = /^\[(.+)\]$/.exec(name)?.[1];
  if (!attribute) return typeNamed(file, name, index, scopes);
  const found = typeNamed(file, `${attribute}Attribute`, index, scopes, true);
  return found.length ? found : typeNamed(file, attribute, index, scopes);
}

function typeNamed(file, name, index, scopes, isExact = false) {
  const [first, ...rest] = name.split(".");
  const alias = (file.usings ?? []).find((using) => using.alias === first);
  if (alias) return lookUp(index, file, [alias.name, ...rest].join("."), [""], ".", isExact);
  return lookUp(index, file, name, csharpScopesOf(file, scopes), ".", isExact);
}

export function resolveCsharp(file, spec, index, { own }) {
  const using = (file.usings ?? []).find((one) => one.name === spec);
  const files = using?.isStatic ? lookUp(index, file, spec, [""], ".") : [];
  const isOwn = own.some((name) => name === spec || name.startsWith(`${spec}.`) || spec.startsWith(`${name}.`));
  return { files, pkg: isOwn ? null : packageOf(spec, "csharp") };
}

// A <Using Include="A.B" /> in a .csproj is a global using for its files.
export function csprojOf(csprojText, dir) {
  const usings = [...csprojText.matchAll(/<Using\s+Include="([\w.]+)"(?![^>]*\bAlias=)(?![^>]*\bStatic="true")/g)].map((m) => m[1]);
  const uses = [...csprojText.matchAll(/<ProjectReference\s+Include="([^"]+)"/g)].map((m) => dirOf(joinPath(dir, m[1].replaceAll("\\", "/"))));
  return { dir, usings, ...(uses.length && { uses }) };
}
