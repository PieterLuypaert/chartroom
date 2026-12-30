import { csharpName, csharpScopes, resolveCsharp } from "./resolve/csharp.js";
import { resolveDart } from "./resolve/dart.js";
import { elixirName, resolveElixir } from "./resolve/elixir.js";
import { goName, goPackages, resolveGo } from "./resolve/go.js";
import { appsIn, resolveJs } from "./resolve/js.js";
import { jvmIndex, jvmName, jvmTypesOf, resolveJvm } from "./resolve/jvm.js";
import { around, dirOf, lookUp, namesIndex, push } from "./resolve/paths.js";
import { resolvePhp } from "./resolve/php.js";
import { phpClasses, phpName } from "./resolve/php-names.js";
import { pythonIndex, resolvePython } from "./resolve/python.js";
import { resolveRuby, rubyIndex } from "./resolve/ruby.js";
import { resolveRust } from "./resolve/rust.js";
import { resolveSwift, swiftModules, swiftName } from "./resolve/swift.js";

const JS_EXTS = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "vue", "svelte", "astro"];

export function resolverFor(files, { aliases = [], goModules = [], psr4 = [], crates = [], dartPackages = [], csprojs = [], packages = [] } = {}) {
  const apps = appsIn(files, packages);
  const paths = new Set(files.map((file) => file.path));
  const pythonModules = pythonIndex(files);
  const jvm = jvmIndex(files);
  const rust = { paths, crates, rootDirs: files.filter((file) => /(^|\/)(lib|main)\.rs$/.test(file.path)).map((file) => dirOf(file.path)) };
  const goDirs = new Map();
  for (const file of files) {
    if (file.lang !== "go" || file.path.endsWith("_test.go")) continue;
    const dir = dirOf(file.path);
    push(goDirs, dir, file.path);
  }
  const jsFile = (base) => {
    if (paths.has(base)) return base;
    for (const ext of JS_EXTS) if (paths.has(`${base}.${ext}`)) return `${base}.${ext}`;
    for (const ext of JS_EXTS) if (paths.has(`${base}/index.${ext}`)) return `${base}/index.${ext}`;
    // TypeScript falls back to declarations (types/index.d.ts for "../types") only where no code file answers.
    for (const declared of [`${base}.d.ts`, `${base}/index.d.ts`]) if (paths.has(declared)) return declared;
    const stripped = base.replace(/\.(js|jsx|mjs|cjs)$/, "");
    return stripped !== base ? jsFile(stripped) : null;
  };
  const ruby = rubyIndex(files);
  const swift = swiftModules(files);
  const elixirRoots = new Set(files.filter((file) => file.lang === "elixir").flatMap((file) => (file.declares ?? []).map((name) => name.split(".")[0])));
  const csharp = csharpScopes(files, csprojs);
  const groups = { ruby: ruby.groups, csharp: csharp.groups };
  const index = namesIndex(files, (file) => [...ruby.loadedAs(file), ...swift.typesOf(file), ...jvmTypesOf(file)], (file) => (file.lang === "ruby" ? ruby.spacesOf(file) : [file.lang]), (file) => groups[file.lang]);
  const php = phpClasses(files);
  const go = goPackages(files);
  const resolve = (file, spec, names = []) => {
    if (file.lang === "js") return resolveJs(file, spec, jsFile, around(aliases, file.path), around(apps, file.path));
    if (file.lang === "python") return resolvePython(file, spec, pythonModules, names);
    if (file.lang === "go") return resolveGo(file, spec, goDirs, goModules);
    if (file.lang === "php") return resolvePhp(spec, paths, around(psr4, file.path));
    if (file.lang === "jvm") return resolveJvm(file, spec, jvm, index);
    if (file.lang === "rust") return resolveRust(file, spec, rust);
    if (file.lang === "dart") return resolveDart(file, spec, paths, dartPackages);
    if (file.lang === "csharp") return resolveCsharp(file, spec, index, csharp);
    if (file.lang === "ruby") return resolveRuby(file, spec, paths, ruby);
    if (file.lang === "elixir") return resolveElixir(file, spec, index, elixirRoots);
    if (file.lang === "swift") return resolveSwift(spec, swift);
    return { files: [], pkg: null };
  };
  resolve.inScope = (file, name) => {
    if (file.lang === "csharp") return csharpName(file, name, index, csharp);
    if (file.lang === "ruby") return ruby.appOf(file) === null ? [] : lookUp(index, file, name, [...(file.opens ?? []), ""], "::");
    if (file.lang === "elixir") return elixirName(file, name, index);
    if (file.lang === "swift") return swiftName(file, name, index, swift);
    if (file.lang === "go") return goName(file, name, go);
    if (file.lang === "php") return phpName(file, name, php);
    if (file.lang === "jvm") return jvmName(file, name, index);
    return [];
  };
  return resolve;
}
