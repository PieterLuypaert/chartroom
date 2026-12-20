// Where each import leads, and which endpoint answers each web request. Paths are relative to the
// project's folder, with "/" between folders; a repo is the folder its files sit under ("" for a
// project that is one repo).

// Adds a value to the list a map keeps under a key, in place: copying the list for each value grows
// with the square of a big project's size.
const push = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
};

const JS_EXTS = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "vue", "svelte", "astro"];
const NODE_BUILTINS = new Set(["assert", "async_hooks", "buffer", "child_process", "cluster", "crypto", "dns", "events", "fs", "http", "http2", "https", "module", "net", "os", "path", "perf_hooks", "process", "querystring", "readline", "stream", "string_decoder", "timers", "tls", "url", "util", "v8", "vm", "worker_threads", "zlib"]);
// The packages Java, Kotlin and Android come with, which name no outside package.
const JVM_PLATFORM = new Set(["java", "javax", "kotlin", "jdk", "android"]);
// Rust's own crates, and the words a path starts with inside a crate.
const RUST_OWN = new Set(["std", "core", "alloc", "proc_macro", "test", "crate", "self", "super"]);
const PYTHON_STDLIB = new Set(["abc", "argparse", "asyncio", "base64", "collections", "contextlib", "copy", "csv", "dataclasses", "datetime", "decimal", "email", "enum", "functools", "glob", "hashlib", "hmac", "http", "importlib", "inspect", "io", "itertools", "json", "logging", "math", "operator", "os", "pathlib", "pickle", "random", "re", "secrets", "shutil", "signal", "socket", "sqlite3", "string", "subprocess", "sys", "tempfile", "textwrap", "threading", "time", "traceback", "typing", "unittest", "urllib", "uuid", "warnings", "zoneinfo", "__future__"]);

// The libraries Ruby comes with, by the first part of what is required (net/http is net).
const RUBY_STDLIB = new Set(["json", "set", "net", "uri", "yaml", "psych", "csv", "time", "date", "fileutils", "securerandom", "digest", "logger", "open3", "optparse", "pathname", "tempfile", "tmpdir", "erb", "bigdecimal", "benchmark", "English", "socket", "stringio", "timeout", "openssl", "base64", "pp", "forwardable", "singleton", "ostruct", "shellwords", "monitor", "observer", "zlib", "open-uri", "etc", "io", "ripper", "coverage", "objspace", "weakref", "delegate", "abbrev", "find", "prettyprint", "rbconfig", "resolv", "strscan", "syslog", "thread", "matrix", "prime", "rubygems", "bundler"]);

// The modules Elixir and Erlang/OTP's Elixir side come with, which name no outside package.
const ELIXIR_OWN = new Set(["Kernel", "Enum", "Stream", "List", "Map", "MapSet", "Keyword", "String", "Integer", "Float", "Tuple", "Range", "Atom", "Function", "IO", "File", "Path", "System", "Process", "Port", "Node", "Code", "Module", "Macro", "Access", "Agent", "Task", "GenServer", "Supervisor", "DynamicSupervisor", "Registry", "Application", "Logger", "Date", "DateTime", "NaiveDateTime", "Time", "Calendar", "URI", "Base", "Regex", "Exception", "Inspect", "Protocol", "Record", "Bitwise", "Version", "Config", "ExUnit", "Mix", "IEx", "EEx"]);

// The modules Apple's platforms and Swift itself come with, which name no outside package.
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

// The package an import names, as npm or PyPI knows it, or null for one of the language's own.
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
    // The package's own parts are those before its first class (dagger.Module is dagger's).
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

// The resolver for a project: given a file and one of its imports, the files it leads to, or the
// package it names. `aliases` are the TypeScript paths of each folder with a tsconfig, `goModules`
// the module of each folder with a go.mod, `crates` the Rust crate of each folder with a Cargo.toml;
// a file uses those of the folders it is in, nearest first. `dartPackages` are the Dart package of
// each folder with a pubspec.yaml, which any file of the project may import by name. `csprojs` are
// the folder of each .csproj and the usings it adds for all of that folder's files.
//
// The resolver's `inScope(file, name)` gives the files a name the file writes leads to, for the
// languages whose files see types by name rather than by importing a file.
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
    // A project's own declarations, only where no code file answers: types/index.d.ts for "../types".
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

// Names in scope. Every type or module the project defines, by its full name (`declares`, with
// the language's own separator), with the files that define it: a C# partial class or a Swift
// type spread over extensions has several. `moreOf` gives the names a file defines beyond those it
// declares, as Rails gives a file the name of its path. `words` holds every part of those names, so
// a name whose first part is none of them (most names a file writes) is passed over at once.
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

// The files a name leads to: the name, or else its longest leading part that is defined
// (Order.Create is the type Order), under the first of `scopes` that defines it, other than the
// file itself. A name the file defines itself leads nowhere.
// With `isExact`, only the whole name is looked up, for a language whose names name no members.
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

// C#: the namespaces the project declares, and the global usings of each group of files: those
// under one .csproj's folder (the nearest), or of one repo where there is none.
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

// The scopes a C# file's names are looked up in, in order: its own namespaces and those they are
// inside (A.B, then A), its usings (a using static's type too), the global usings of its group,
// and the global namespace.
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

// A using static leads to the type it names. A using of no namespace of the project names a
// package, by its first two parts (Stripe, Newtonsoft.Json); System and what is under it are C#'s own.
function resolveCsharp(file, spec, index, { own }) {
  const using = (file.usings ?? []).find((one) => one.name === spec);
  const files = using?.isStatic ? lookUp(index, file, spec, [""], ".") : [];
  const isOwn = own.some((name) => name === spec || name.startsWith(`${spec}.`) || spec.startsWith(`${name}.`));
  return { files, pkg: isOwn ? null : packageOf(spec, "csharp") };
}

// Elixir: a name is written in full (Shop.Orders, %Shop.Orders.Order{}), or short after an alias,
// whose full name it then is; a controller a Phoenix router names is also looked up under each
// module its scopes put before it. Only whole module names count: a function's name is lowercase.
function elixirName(file, name, index) {
  const [first, ...rest] = name.split(".");
  const alias = (file.aliases ?? []).findLast((one) => one.short === first);
  if (alias) return lookUp(index, file, [alias.full, ...rest].join("."), [""], ".", true);
  return lookUp(index, file, name, ["", ...(file.prefixes ?? [])], ".", true);
}

// An alias, import, use or require leads to the file that defines the module. One of a module the
// project does not define names a package by its first part (Ecto, Phoenix, Oban), or none for
// Elixir's own; a module under one of the project's own first parts (Shop.Generated) names none.
function resolveElixir(file, spec, index, roots) {
  const files = lookUp(index, file, spec, [""], ".", true);
  if (files.length || index.index.has(`elixir|${spec}`)) return { files, pkg: null };
  return { files: [], pkg: roots.has(spec.split(".")[0]) ? null : packageOf(spec, "elixir") };
}

// Swift: where a Package.swift is, each folder right under its Sources/ and Tests/ is a module,
// named after the folder; elsewhere a repo is one module, as an Xcode app is. A file's types are
// kept under its module (ShopCore.Order). Its names are looked up in its own module, then in each
// module of the project it imports, then as written (ShopCore.Order in full).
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

// An import of no module of the project and none of Apple's names the package of that module.
function resolveSwift(spec, { names }) {
  return { files: [], pkg: names.has(spec) ? null : packageOf(spec, "swift") };
}

// Ruby: the files a require can reach, by their path below a lib/ (or, as RSpec and Minitest load
// them, a spec/ or test/) of their repo; and the Rails apps, each the folder that holds a
// config/application.rb. In a Rails app classes are loaded by name with no require: each folder right
// under app/ is a root (and its concerns/), as is lib/, and a file defines the name of its path below
// its root, camelized (app/services/orders/checkout_service.rb is Orders::CheckoutService).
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

// A require_relative ("./x") leads from the file's folder, .rb added; a require to the file below a
// lib/ of the repo, else it names a package by its first part (stripe, aws-sdk-s3), or none for
// Ruby's own.
function resolveRuby(file, spec, paths, { required }) {
  if (spec.startsWith(".")) {
    const path = joinPath(dirOf(file.path), spec.endsWith(".rb") ? spec : `${spec}.rb`);
    return { files: paths.has(path) ? [path] : [], pkg: null };
  }
  const found = required.get(`${file.repo}|${spec.replace(/\.rb$/, "")}`);
  return found ? { files: [found], pkg: null } : { files: [], pkg: packageOf(spec, "ruby") };
}

// A .csproj's folder, and the usings it adds to every file under it (<Using Include="A.B" />).
export function csprojOf(csprojText, dir) {
  const usings = [...csprojText.matchAll(/<Using\s+Include="([\w.]+)"(?![^>]*\bAlias=)(?![^>]*\bStatic="true")/g)].map((m) => m[1]);
  return { dir, usings };
}

// The entries of the folders a path is in, the nearest folder's first.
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

// composer.json's PSR-4 roots: each namespace and the folder its classes are in.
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

// The module a go.mod names, for the files in `dir`.
export function goModuleOf(goModText, dir) {
  const module = /^module\s+(\S+)/m.exec(goModText)?.[1];
  return module ? { dir, module } : null;
}

// Every Python module by its dotted name, from the repo's top and from a src folder.
// Every Python module by the dotted names it can be imported by. A project's code often runs from
// a folder below the repo's top (backend/, src/), so a module is known by the end of its dotted
// path too: two parts or more, and one alone only for a module at the top of a folder that is no
// package (no __init__.py), as a script's own folder is. The first file to claim a name keeps it.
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

// `from . import users` names a module too: each name is tried as one before the package itself.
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

// Java and Kotlin: every file by the names it can be imported by (its package with its own name, or
// with a name it defines at its top level), and the files of each package. The first file to claim
// a name keeps it. `roots` are the first three parts of the project's own packages, so an import of
// its own code that leads to no file (generated code) names no outside package, while one of the
// company whose packages the project's sit under (org.springframework.samples) still does.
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

// Java and Kotlin's types by their full names, for names in scope: the capitalized names a file
// defines at its top level, under its package.
const jvmTypesOf = (file) => (file.lang === "jvm" ? (file.defs ?? []).filter((name) => /^[A-Z]/.test(name)).map((name) => (file.namespace ? `${file.namespace}.${name}` : name)) : []);

// A name a Java or Kotlin file writes is looked up as Java does: a name one of its imports names is
// left to that import, so it does not count twice; then its own package, the packages it imports
// with a wildcard, and the name in full.
function jvmName(file, name, index) {
  const first = name.split(".")[0];
  if ((file.imports ?? []).some((one) => !one.spec.endsWith(".*") && one.spec.split(".").pop() === first)) return [];
  return lookUp(index, file, name, [...(file.namespace ? [file.namespace] : []), ...wildcardsOf(file), ""], ".");
}

const wildcardsOf = (file) => (file.imports ?? []).filter((one) => one.spec.endsWith(".*")).map((one) => one.spec.slice(0, -2));

// An import leads to the file that defines its name. A wildcard leaves its package's files to the
// names the file writes (see jvmName), which link each type it uses; one whose package has no type
// the file writes leads to every file of the package, as a Kotlin file may import a package only
// for its functions, whose lowercase names are not read. A static import or a class inside a class
// leads to the file of the class it is in: the shorter names tried are those of classes, which
// start with a capital.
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

// A Cargo.toml's crate: the name its code is used by (its library's name, else its package's, with
// - as _), for the files in `dir`. A workspace's own Cargo.toml names none.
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

// Where a Rust file's module path starts, and the path: a lib.rs, main.rs or build.rs is a crate's
// root, as is a file right in a crate's tests/, examples/, benches/ or src/bin/. Any other file is
// a module of the nearest root above it: src/a/b.rs and src/a/b/mod.rs are both a::b.
function rustModuleOf(path, crateDir, rootDirs) {
  if (/(^|\/)(lib|main|build)\.rs$/.test(path)) return { base: dirOf(path), path: [], isRoot: true };
  const own = /^(tests|examples|benches|src\/bin)\//.exec(crateDir ? path.slice(crateDir.length + 1) : path)?.[1];
  const nearest = rootDirs.filter((dir) => !dir || path.startsWith(`${dir}/`)).sort((a, b) => b.length - a.length)[0];
  const base = own ? joinPath(crateDir, own) : nearest ?? dirOf(path);
  if (dirOf(path) === base && own) return { base, path: [], isRoot: true };
  const segments = path.slice(base ? base.length + 1 : 0).replace(/\.rs$/, "").split("/");
  return { base, path: segments.at(-1) === "mod" ? segments.slice(0, -1) : segments, isRoot: false };
}

// A use path leads to the file of the deepest module it names: crate:: from the crate's root,
// self:: and super:: from the file's own module, a crate's name into that crate of the project, and
// a first name that is a module inside the file's own (as `mod scan; use scan::Progress;`) there.
// An item of a crate's root (crate::Config) leads to its root file. Any other first name is a
// crate from outside, or one of Rust's own.
function resolveRust(file, spec, { paths, crates, rootDirs }) {
  const crate = around(crates, file.path)[0];
  const here = rustModuleOf(file.path, crate?.dir ?? "", rootDirs);
  const segments = spec.replace(/^::/, "").split("::").filter((one) => one && one !== "*");
  // The file of the deepest module along `path` that is at least `least` names long.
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

// A pubspec.yaml's package: the name it is imported by, for the files in `dir`.
export function dartPackageOf(pubspecText, dir) {
  const name = /^name:\s*['"]?(\w+)/m.exec(pubspecText)?.[1];
  return name ? { dir, name } : null;
}

// A relative URI leads from the file's folder; package:<name>/<path> to <path> under the lib/ of the
// project's package <name>, the one in the file's own repo first. dart: is Dart's own, and any other
// package:<name> is the outside package <name>.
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

// JSON with comments and trailing commas made plain JSON. Comments are found outside strings only,
// so "@/*" and "**/*.ts" stay as they are.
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

// Where the string that starts at `start` (its opening quote) ends, just past its closing quote.
function endOfString(text, start) {
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === '"') return i + 1;
  }
  return text.length;
}

// A tsconfig's paths as prefixes to try, each with the folders it stands for, for the files in
// `dir` (the tsconfig's folder). JSON with comments and trailing commas is read as TypeScript
// reads it.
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
  // With a baseUrl, a bare import is looked for under it before it counts as a package.
  return options.baseUrl ? [...paths, { dir, prefix: "", targets: [base] }] : paths;
}

const segmentsOf = (path) => path.split("/").filter(Boolean).map((part) => (/^(:|\{|<|\[|\*)/.test(part) ? ":" : part.toLowerCase()));

// The endpoint that answers a request: its path ends the way the request's does, a variable part
// matching anything, and at least one fixed part the same. The longest such match wins, one as long
// as the request before one that is not. A request that names only part of the address (its start
// lives in settings) still finds its endpoint. Two equal matches in different files are a guess,
// so the request is left without one. A mount answers what no other endpoint does (see mountFor).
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

// The mount whose path the request's starts with, a variable part matching anything; the longest
// such mount wins, and two as long in different files are a guess. A mount at / answers nothing.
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

// How many fixed parts the two share from their ends, or 0 when they part ways. The request may
// lack one leading part of the route's (a prefix kept in settings).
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
