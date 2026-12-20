// In place: copying the list for each value is quadratic in a big project's size.
const push = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
};

const JS_EXTS = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "vue", "svelte", "astro"];
const NODE_BUILTINS = new Set(["assert", "async_hooks", "buffer", "child_process", "cluster", "crypto", "dns", "events", "fs", "http", "http2", "https", "module", "net", "os", "path", "perf_hooks", "process", "querystring", "readline", "stream", "string_decoder", "timers", "tls", "url", "util", "v8", "vm", "worker_threads", "zlib"]);
const JVM_PLATFORM = new Set(["java", "javax", "kotlin", "jdk", "android"]);
const RUST_OWN = new Set(["std", "core", "alloc", "proc_macro", "test", "crate", "self", "super"]);
const PYTHON_STDLIB = new Set(["abc", "argparse", "asyncio", "base64", "collections", "contextlib", "copy", "csv", "dataclasses", "datetime", "decimal", "email", "enum", "functools", "glob", "hashlib", "hmac", "http", "importlib", "inspect", "io", "itertools", "json", "logging", "math", "operator", "os", "pathlib", "pickle", "random", "re", "secrets", "shutil", "signal", "socket", "sqlite3", "string", "subprocess", "sys", "tempfile", "textwrap", "threading", "time", "traceback", "typing", "unittest", "urllib", "uuid", "warnings", "zoneinfo", "__future__"]);

const RUBY_STDLIB = new Set(["json", "set", "net", "uri", "yaml", "psych", "csv", "time", "date", "fileutils", "securerandom", "digest", "logger", "open3", "optparse", "pathname", "tempfile", "tmpdir", "erb", "bigdecimal", "benchmark", "English", "socket", "stringio", "timeout", "openssl", "base64", "pp", "forwardable", "singleton", "ostruct", "shellwords", "monitor", "observer", "zlib", "open-uri", "etc", "io", "ripper", "coverage", "objspace", "weakref", "delegate", "abbrev", "find", "prettyprint", "rbconfig", "resolv", "strscan", "syslog", "thread", "matrix", "prime", "rubygems", "bundler"]);

const ELIXIR_OWN = new Set(["Kernel", "Enum", "Stream", "List", "Map", "MapSet", "Keyword", "String", "Integer", "Float", "Tuple", "Range", "Atom", "Function", "IO", "File", "Path", "System", "Process", "Port", "Node", "Code", "Module", "Macro", "Access", "Agent", "Task", "GenServer", "Supervisor", "DynamicSupervisor", "Registry", "Application", "Logger", "Date", "DateTime", "NaiveDateTime", "Time", "Calendar", "URI", "Base", "Regex", "Exception", "Inspect", "Protocol", "Record", "Bitwise", "Version", "Config", "ExUnit", "Mix", "IEx", "EEx"]);

const SWIFT_OWN = new Set(["Swift", "Foundation", "FoundationNetworking", "Dispatch", "Darwin", "Glibc", "os", "OSLog", "Observation", "SwiftUI", "SwiftUICore", "UIKit", "AppKit", "WatchKit", "Combine", "SwiftData", "CoreData", "CoreGraphics", "CoreImage", "CoreLocation", "CoreML", "CoreMotion", "CoreBluetooth", "CoreText", "CoreAnimation", "QuartzCore", "MapKit", "AVFoundation", "AVKit", "Photos", "PhotosUI", "WebKit", "Charts", "WidgetKit", "StoreKit", "CloudKit", "Security", "CryptoKit", "Network", "UserNotifications", "Vision", "NaturalLanguage", "Speech", "ARKit", "RealityKit", "SceneKit", "SpriteKit", "GameKit", "HealthKit", "Contacts", "EventKit", "LocalAuthentication", "AuthenticationServices", "Metal", "MetalKit", "Accelerate", "simd", "XCTest", "Testing", "PackageDescription"]);

export const dirOf = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
export const joinPath = (...parts) => normalize(parts.filter(Boolean).join("/"));

function normalize(path) {
  const out = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

export function packageOf(spec, lang) {
  if (lang === "js") {
    if (spec.startsWith("node:") || spec.startsWith("bun:")) return null;
    const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
    return NODE_BUILTINS.has(name) ? null : name;
  }
  if (lang === "python") {
    const name = spec.split(".")[0];
    return name && !PYTHON_STDLIB.has(name) ? name : null;
  }
  if (lang === "go") return spec.includes(".") ? spec.split("/").slice(0, 3).join("/") : null;
  if (lang === "php") return spec.includes("\\") && !spec.startsWith("App\\") ? spec.split("\\")[0] : null;
  if (lang === "jvm") {
    const parts = spec.replace(/\.\*$/, "").split(".");
    const firstClass = parts.findIndex((part) => /^[A-Z]/.test(part));
    const folders = firstClass > 0 ? parts.slice(0, firstClass) : parts;
    return JVM_PLATFORM.has(parts[0]) ? null : folders.slice(0, 2).join(".");
  }
  if (lang === "rust") {
    const name = spec.replace(/^::/, "").split("::")[0];
    return RUST_OWN.has(name) ? null : name;
  }
  if (lang === "dart") return /^package:(\w+)/.exec(spec)?.[1] ?? null;
  if (lang === "ruby") {
    const name = spec.split("/")[0];
    return RUBY_STDLIB.has(name) ? null : name;
  }
  if (lang === "swift") return SWIFT_OWN.has(spec) ? null : spec;
  if (lang === "elixir") {
    const name = spec.split(".")[0];
    return ELIXIR_OWN.has(name) ? null : name;
  }
  if (lang === "csharp") return spec === "System" || spec.startsWith("System.") ? null : spec.split(".").slice(0, 2).join(".");
  return null;
}

export function resolverFor(files, { aliases = [], goModules = [], psr4 = [], crates = [], dartPackages = [], csprojs = [] } = {}) {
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
  const index = namesIndex(files, (file) => [...ruby.loadedAs(file), ...swift.typesOf(file), ...jvmTypesOf(file)]);
  const elixirRoots = new Set(files.filter((file) => file.lang === "elixir").flatMap((file) => (file.declares ?? []).map((name) => name.split(".")[0])));
  const csharp = csharpScopes(files, csprojs);
  const resolve = (file, spec, names = []) => {
    if (file.lang === "js") return resolveJs(file, spec, jsFile, around(aliases, file.path));
    if (file.lang === "python") return resolvePython(file, spec, pythonModules, names);
    if (file.lang === "go") return resolveGo(spec, goDirs, around(goModules, file.path)[0]);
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
    if (file.lang === "jvm") return jvmName(file, name, index);
    return [];
  };
  return resolve;
}

function namesIndex(files, moreOf = () => []) {
  const index = new Map();
  const words = new Set();
  for (const file of files) {
    for (const name of new Set([...(file.declares ?? []), ...moreOf(file)])) {
      push(index, `${file.lang}|${name}`, file.path);
      for (const word of name.split(/\.|::/)) words.add(word);
    }
  }
  return { index, words };
}

function lookUp({ index, words }, file, name, scopes, separator, isExact = false) {
  const parts = name.split(/\.|::/);
  if (!words.has(parts[0])) return [];
  for (let end = parts.length; end > (isExact ? parts.length - 1 : 0); end -= 1) {
    const head = parts.slice(0, end).join(separator);
    for (const scope of scopes) {
      const found = index.get(`${file.lang}|${scope ? `${scope}${separator}${head}` : head}`);
      if (found) return found.filter((path) => path !== file.path);
    }
  }
  return [];
}

// C# global usings apply to every file of their .csproj.
function csharpScopes(files, csprojs) {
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

function csharpName(file, name, index, scopes) {
  const [first, ...rest] = name.split(".");
  const alias = (file.usings ?? []).find((using) => using.alias === first);
  if (alias) return lookUp(index, file, [alias.name, ...rest].join("."), [""], ".");
  return lookUp(index, file, name, csharpScopesOf(file, scopes), ".");
}

function resolveCsharp(file, spec, index, { own }) {
  const using = (file.usings ?? []).find((one) => one.name === spec);
  const files = using?.isStatic ? lookUp(index, file, spec, [""], ".") : [];
  const isOwn = own.some((name) => name === spec || name.startsWith(`${spec}.`) || spec.startsWith(`${name}.`));
  return { files, pkg: isOwn ? null : packageOf(spec, "csharp") };
}

// Elixir module names are capitalized; a function's name is lowercase.
function elixirName(file, name, index) {
  const [first, ...rest] = name.split(".");
  const alias = (file.aliases ?? []).findLast((one) => one.short === first);
  if (alias) return lookUp(index, file, [alias.full, ...rest].join("."), [""], ".", true);
  return lookUp(index, file, name, ["", ...(file.prefixes ?? [])], ".", true);
}

function resolveElixir(file, spec, index, roots) {
  const files = lookUp(index, file, spec, [""], ".", true);
  if (files.length || index.index.has(`elixir|${spec}`)) return { files, pkg: null };
  return { files: [], pkg: roots.has(spec.split(".")[0]) ? null : packageOf(spec, "elixir") };
}

// SwiftPM: each folder right under Sources/ and Tests/ is a module named after it; an Xcode app is one module.
function swiftModules(files) {
  const packages = files.filter((file) => file.lang === "swift" && /(^|\/)Package\.swift$/.test(file.path)).map((file) => dirOf(file.path)).sort((a, b) => b.length - a.length);
  const names = new Set();
  const moduleOf = new Map();
  for (const file of files) {
    if (file.lang !== "swift") continue;
    const dir = packages.find((one) => !one || file.path.startsWith(`${one}/`));
    const below = dir === undefined ? null : /^(?:Sources|Tests)\/([^/]+)\//.exec(dir ? file.path.slice(dir.length + 1) : file.path)?.[1];
    if (below) names.add(below);
    moduleOf.set(file.path, below ?? `repo:${file.repo}`);
  }
  const typesOf = (file) => (file.lang === "swift" ? (file.types ?? []).map((name) => `${moduleOf.get(file.path)}.${name}`) : []);
  return { names, moduleOf, typesOf };
}

function swiftName(file, name, index, { names, moduleOf }) {
  const imported = (file.imports ?? []).map((one) => one.spec).filter((spec) => names.has(spec));
  return lookUp(index, file, name, [moduleOf.get(file.path), ...imported, ""], ".");
}

function resolveSwift(spec, { names }) {
  return { files: [], pkg: names.has(spec) ? null : packageOf(spec, "swift") };
}

// RSpec and Minitest put spec/ and test/ on the load path. Rails autoloads by name: each folder under app/ (and its concerns/) and lib/ is a root, and a path below it camelized is the constant it defines.
function rubyIndex(files) {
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
  const appOf = (file) => apps.find((dir) => !dir || file.path.startsWith(`${dir}/`)) ?? null;
  const loadedAs = (file) => {
    if (file.lang !== "ruby") return [];
    const app = appOf(file);
    if (app === null) return [];
    const below = /^(?:app\/[^/]+\/(?:concerns\/)?|lib\/)(.+)\.rb$/.exec(app ? file.path.slice(app.length + 1) : file.path)?.[1];
    return below ? [below.split("/").map((part) => part.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("")).join("::")] : [];
  };
  return { required, appOf, loadedAs };
}

// Ruby: require_relative resolves from the file's own folder.
function resolveRuby(file, spec, paths, { required }) {
  if (spec.startsWith(".")) {
    const path = joinPath(dirOf(file.path), spec.endsWith(".rb") ? spec : `${spec}.rb`);
    return { files: paths.has(path) ? [path] : [], pkg: null };
  }
  const found = required.get(`${file.repo}|${spec.replace(/\.rb$/, "")}`);
  return found ? { files: [found], pkg: null } : { files: [], pkg: packageOf(spec, "ruby") };
}

// A <Using Include="A.B" /> in a .csproj is a global using for its files.
export function csprojOf(csprojText, dir) {
  const usings = [...csprojText.matchAll(/<Using\s+Include="([\w.]+)"(?![^>]*\bAlias=)(?![^>]*\bStatic="true")/g)].map((m) => m[1]);
  return { dir, usings };
}

const around = (entries, path) => entries.filter((entry) => !entry.dir || path.startsWith(`${entry.dir}/`)).sort((a, b) => b.dir.length - a.dir.length);

function resolveJs(file, spec, jsFile, aliases) {
  if (spec.startsWith(".")) {
    const found = jsFile(joinPath(dirOf(file.path), spec));
    return { files: found ? [found] : [], pkg: null };
  }
  for (const alias of aliases) {
    if (alias.isExact ? spec !== alias.prefix : !spec.startsWith(alias.prefix)) continue;
    for (const target of alias.targets) {
      const found = jsFile(joinPath(target, spec.slice(alias.prefix.length)));
      if (found) return { files: [found], pkg: null };
    }
  }
  if (/^[~@#]\//.test(spec)) {
    for (const root of ["src", ""]) {
      const found = jsFile(joinPath(file.repo, root, spec.slice(2)));
      if (found) return { files: [found], pkg: null };
    }
  }
  return { files: [], pkg: packageOf(spec, "js") };
}

function resolvePhp(spec, paths, roots) {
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

export function goModuleOf(goModText, dir) {
  const module = /^module\s+(\S+)/m.exec(goModText)?.[1];
  return module ? { dir, module } : null;
}

// Python puts a script's own folder (no __init__.py) on sys.path, so its modules import by their bare name.
function pythonIndex(files) {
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
function resolvePython(file, spec, modules, names) {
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

function jvmIndex(files) {
  const names = new Map();
  const packages = new Map();
  const roots = new Set();
  for (const file of files) {
    if (file.lang !== "jvm" || !file.namespace) continue;
    const stem = file.path.slice(file.path.lastIndexOf("/") + 1).replace(/\.\w+$/, "");
    for (const name of [stem, ...file.defs]) if (!names.has(`${file.namespace}.${name}`)) names.set(`${file.namespace}.${name}`, file.path);
    push(packages, file.namespace, file.path);
    roots.add(file.namespace.split(".").slice(0, 3).join("."));
  }
  return { names, packages, roots: [...roots] };
}

const jvmTypesOf = (file) => (file.lang === "jvm" ? (file.defs ?? []).filter((name) => /^[A-Z]/.test(name)).map((name) => (file.namespace ? `${file.namespace}.${name}` : name)) : []);

// Java: a single-type import wins over the file's own package, which wins over wildcard imports.
function jvmName(file, name, index) {
  const first = name.split(".")[0];
  if ((file.imports ?? []).some((one) => !one.spec.endsWith(".*") && one.spec.split(".").pop() === first)) return [];
  return lookUp(index, file, name, [...(file.namespace ? [file.namespace] : []), ...wildcardsOf(file), ""], ".");
}

const wildcardsOf = (file) => (file.imports ?? []).filter((one) => one.spec.endsWith(".*")).map((one) => one.spec.slice(0, -2));

// A Kotlin wildcard import may be only for a package's top-level functions.
function resolveJvm(file, spec, { names, packages, roots }, index) {
  const name = spec.replace(/\.\*$/, "");
  if (name !== spec && packages.has(name)) {
    const inPackage = packages.get(name);
    const isUsed = (file.refs ?? []).some((ref) => jvmName(file, ref, index).some((path) => inPackage.includes(path)));
    return { files: isUsed ? [] : inPackage, pkg: null };
  }
  const parts = name.split(".");
  for (let end = parts.length; end > 1; end -= 1) {
    if (end < parts.length && !/^[A-Z]/.test(parts[end - 1])) break;
    const found = names.get(parts.slice(0, end).join("."));
    if (found) return { files: [found], pkg: null };
  }
  const isOwn = roots.some((root) => name === root || name.startsWith(`${root}.`));
  return { files: [], pkg: isOwn ? null : packageOf(spec, "jvm") };
}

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
function resolveRust(file, spec, { paths, crates, rootDirs }) {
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

export function dartPackageOf(pubspecText, dir) {
  const name = /^name:\s*['"]?(\w+)/m.exec(pubspecText)?.[1];
  return name ? { dir, name } : null;
}

// Dart: package:<name>/<path> is <path> under the lib/ of package <name>; dart: is the SDK's own.
function resolveDart(file, spec, paths, packages) {
  const found = (path) => ({ files: paths.has(path) ? [path] : [], pkg: null });
  if (!/^\w+:/.test(spec)) return found(joinPath(dirOf(file.path), spec));
  const named = /^package:(\w+)\/(.+)$/.exec(spec);
  const isHome = (one) => Number(!file.repo || one.dir === file.repo || one.dir.startsWith(`${file.repo}/`));
  const own = named && packages.filter((one) => one.name === named[1]).sort((a, b) => isHome(b) - isHome(a))[0];
  if (own) return found(joinPath(own.dir, "lib", named[2]));
  return { files: [], pkg: packageOf(spec, "dart") };
}

function resolveGo(spec, goDirs, found) {
  const module = found?.module;
  if (module && (spec === module || spec.startsWith(`${module}/`))) {
    const dir = joinPath(found.dir, spec.slice(module.length + 1));
    return { files: goDirs.get(dir) ?? [], pkg: null };
  }
  return { files: [], pkg: packageOf(spec, "go") };
}

// tsconfig paths such as "@/*" hold comment openers, so comments are only stripped outside strings.
export function withoutComments(text) {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"') {
      const end = endOfString(text, i);
      out += text.slice(i, end);
      i = end - 1;
    } else if (char === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i += 1;
      out += "\n";
    } else if (char === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 1;
    } else out += char;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

function endOfString(text, start) {
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === '"') return i + 1;
  }
  return text.length;
}

export function aliasesOf(tsconfigText, dir) {
  let config;
  try {
    config = JSON.parse(withoutComments(tsconfigText));
  } catch (error) {
    console.log(`chartroom: the tsconfig paths in ${dir || "the project's folder"} were left out: ${error.message}`);
    return [];
  }
  const options = config?.compilerOptions ?? {};
  const base = joinPath(dir, options.baseUrl ?? ".");
  const paths = Object.entries(options.paths ?? {}).map(([key, targets]) => ({
    dir,
    prefix: key.replace(/\*$/, ""),
    isExact: !key.endsWith("*"),
    targets: targets.map((target) => joinPath(base, target.replace(/\*$/, ""))),
  })).sort((a, b) => b.prefix.length - a.prefix.length);
  // TypeScript looks a bare import up under baseUrl before node_modules.
  return options.baseUrl ? [...paths, { dir, prefix: "", targets: [base] }] : paths;
}

const segmentsOf = (path) => path.split("/").filter(Boolean).map((part) => (/^(:|\{|<|\[|\*)/.test(part) ? ":" : part.toLowerCase()));

export function endpointFor(request, routes) {
  const asked = segmentsOf(request.path);
  let best = null;
  for (const route of routes) {
    if (route.file === request.file || route.isMount) continue;
    if (request.m !== "ANY" && route.m !== "ANY" && request.m !== route.m) continue;
    const answered = segmentsOf(route.p);
    if (!answered.length || answered.length > asked.length + 1) continue;
    const fixed = suffixScore(asked, answered);
    if (!fixed) continue;
    const score = fixed + (answered.length === asked.length ? 0.5 : 0);
    if (!best || score > best.score) best = { route, score, isTied: false };
    else if (score === best.score && route.file !== best.route.file) best.isTied = true;
  }
  if (best) return best.isTied ? null : best.route;
  return mountFor(asked, request.file, routes);
}

function mountFor(asked, file, routes) {
  let best = null;
  for (const route of routes) {
    if (!route.isMount || route.file === file) continue;
    const mounted = segmentsOf(route.p);
    if (!mounted.length || mounted.length > asked.length || mounted.some((part, at) => part !== ":" && asked[at] !== ":" && part !== asked[at])) continue;
    if (!best || mounted.length > best.length) best = { route, length: mounted.length, isTied: false };
    else if (mounted.length === best.length && route.file !== best.route.file) best.isTied = true;
  }
  return best && !best.isTied ? best.route : null;
}

function suffixScore(asked, answered) {
  let fixed = 0;
  for (let i = 1; i <= answered.length; i += 1) {
    const a = asked[asked.length - i];
    const b = answered[answered.length - i];
    if (a === undefined) return i === answered.length && fixed > 0 ? fixed : 0;
    if (a === ":" || b === ":") continue;
    if (a !== b) return 0;
    fixed += 1;
  }
  return fixed;
}
