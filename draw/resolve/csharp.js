import { around, lookUp, push } from "./paths.js";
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
  return { own: [...own], globals, groupOf, scopesOf: new Map() };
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
  const [first, ...rest] = name.split(".");
  const alias = (file.usings ?? []).find((using) => using.alias === first);
  if (alias) return lookUp(index, file, [alias.name, ...rest].join("."), [""], ".");
  return lookUp(index, file, name, csharpScopesOf(file, scopes), ".");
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
  return { dir, usings };
}
