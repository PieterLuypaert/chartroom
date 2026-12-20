// What one file says about itself, read from its text with patterns rather than a parser: what it
// imports, what it defines, the comment at its top, the endpoints it answers and the web requests
// it makes, the programs it runs, and where its routes are mounted: a prefix for all of its own routes (`prefix`), and
// the routers it mounts at a path (`mounts`, each the imported name of a router and its path). Patterns catch most of these, not all of them; Claude fills in what they miss.

const JS = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "vue", "svelte", "astro"];
const LANGS = { python: ["py"], go: ["go"], rust: ["rs"], jvm: ["java", "kt", "kts", "scala", "groovy"], ruby: ["rb"], php: ["php"], csharp: ["cs"], swift: ["swift"], elixir: ["ex", "exs"], dart: ["dart"], shell: ["sh", "bash", "zsh"], sql: ["sql"] };

// The language a file is written in, by its extension, or null for a file that is not code.
export function langOf(path) {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  if (JS.includes(ext)) return "js";
  for (const [lang, exts] of Object.entries(LANGS)) if (exts.includes(ext)) return lang;
  return null;
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
// The line an index of a text is on, by halving over where its lines start, which are counted once
// per text and only when asked: counting the lines before each match instead grows with the square
// of a big file's size.
function lineFinder(text) {
  let starts = null;
  return (index) => {
    if (!starts) {
      starts = [0];
      for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
    }
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle] <= index) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };
}
const all = (pattern, text) => [...text.matchAll(pattern)];

export function extract(path, text) {
  const lang = langOf(path);
  const by = { js: extractJs, python: extractPython, go: extractGo, php: extractPhp, jvm: extractJvm, rust: extractRust, dart: extractDart, csharp: extractCsharp, ruby: extractRuby, elixir: extractElixir, swift: extractSwift }[lang];
  const found = by ? by(path, text) : { imports: [], defs: [], routes: [], requests: [] };
  return { lang, doc: docOf(text), prefix: "", mounts: [], ...found, tests: testsOf(lang, text), programs: programsOf(lang, text) };
}

// The programs a file runs, by the name written in the call, in order and at most MAX_PROGRAMS:
// - JS/TS: spawn, execFile, execa and their Sync forms, Bun.spawn, and exec with the program and a
//   list of arguments (`exec("git", [...])`); a bare exec or execSync with a command line, by its
//   first word; Bun's and zx's $`...`. A dotted exec with one string (`db.exec("...")`) is a
//   database's, not a program.
// - Python subprocess and os.system, Go exec.Command, Rust Command::new, Java and Kotlin
//   ProcessBuilder and Runtime exec, PHP shell_exec, exec, system, passthru, proc_open and popen.
// Only a lowercase name counts, so SQL and variables do not, and a name that runs on into a path
// (bin/console) does not either. A call in a comment is left out, and so are shells, language
// runtimes and package managers (which run the project's own scripts) and the shell's everyday
// tools.
const MAX_PROGRAMS = 20;
// Each pattern's group is the program's name, lowercase as a command is typed.
const RUNS = {
  js: [
    /(?<![\w$])(?:spawn|spawnSync|execFile|execFileSync|execa|execaSync)\s*\(\s*\[?\s*['"`]([a-z][a-z0-9._+-]*)['"`]/g,
    /(?<![\w$])exec(?:Sync)?\s*\(\s*['"`]([a-z][a-z0-9._+-]*)['"`]\s*,\s*\[/g,
    /(?<![\w$.>])exec(?:Sync)?\s*\(\s*['"`]([a-z][a-z0-9._+-]*)[\s'"`]/g,
    /(?<![\w$])\$`\s*([a-z][a-z0-9._+-]*)(?![a-z0-9._+\-/\\:])/g,
  ],
  python: [/\b(?:subprocess\.(?:run|call|check_call|check_output|Popen)|os\.(?:system|popen))\s*\(\s*\[?\s*[rbf]?['"]([a-z][a-z0-9._+-]*)(?![a-z0-9._+\-/\\:])/g],
  go: [/\bexec\.Command(?:Context)?\(\s*(?:[\w.]+\s*,\s*)?"([a-z][a-z0-9._+-]*)"/g],
  rust: [/\bCommand::new\(\s*"([a-z][a-z0-9._+-]*)"/g],
  jvm: [
    /\bProcessBuilder\(\s*(?:(?:listOf|List\.of|Arrays\.asList)\(\s*)?"([a-z][a-z0-9._+-]*)(?![a-z0-9._+\-/\\:])/g,
    /getRuntime\(\)\.exec\(\s*(?:new\s+String\[\]\s*\{\s*|arrayOf\(\s*)?"([a-z][a-z0-9._+-]*)(?![a-z0-9._+\-/\\:])/g,
  ],
  php: [/(?<![\w$>:])(?:shell_exec|exec|system|passthru|proc_open|popen)\s*\(\s*(?:\[\s*)?['"]([a-z][a-z0-9._+-]*)(?![a-z0-9._+\-/\\:])/g],
};
const NOT_PROGRAMS = new Set([
  "sh", "bash", "zsh", "fish", "dash", "ksh", "cmd", "powershell", "pwsh", "env", "sudo", "nohup", "exec",
  "node", "nodejs", "bun", "bunx", "deno", "tsx", "ts-node", "npx", "npm", "pnpm", "yarn", "python", "python3", "pip", "ruby", "perl", "php", "java", "go", "cargo",
  "echo", "printf", "cat", "ls", "rm", "cp", "mv", "mkdir", "rmdir", "touch", "chmod", "chown", "ln", "test", "true", "false", "sleep", "kill", "pkill", "ps",
  "grep", "egrep", "sed", "awk", "head", "tail", "find", "xargs", "which", "cd", "pwd", "tee", "sort", "uniq", "wc", "cut", "tr", "date", "dd", "tar", "gzip", "unzip",
]);

function programsOf(lang, text) {
  const programs = [];
  const found = (RUNS[lang] ?? []).flatMap((pattern) => [...text.matchAll(pattern)]).sort((a, b) => a.index - b.index);
  for (const m of found) {
    if (isInComment(text, m.index)) continue;
    const name = m[1];
    if (!NOT_PROGRAMS.has(name) && !programs.includes(name)) programs.push(name);
    if (programs.length === MAX_PROGRAMS) break;
  }
  return programs;
}

// Whether what is at `index` is in a comment: on a line that opens with one (//, #, /*, or * inside
// a block), or after // later in its line.
function isInComment(text, index) {
  const before = text.slice(text.lastIndexOf("\n", index - 1) + 1, index);
  return /^\s*(?:\/\/|#|\/?\*)/.test(before) || /(?:^|\s)\/\/\s/.test(before);
}

// The titles of the tests a file holds, in order and at most MAX_TESTS, so a test file is described
// by all it checks rather than by its first lines: JS/TS describe, it and test with their first
// string (not a call such as /x/.test(…)); Python test_ functions and Test classes; Go Test
// functions; Java and Kotlin methods under @Test; Rust functions under #[test]; Dart test, group
// and testWidgets with their first string; C# methods under [Fact], [Theory], [Test], [TestCase] or
// [TestMethod]; RSpec's describe, context and it with their first string (or the class a describe
// names), and Minitest's test "…" and def test_…; ExUnit's test and describe with their string;
// XCTest's func test… and Swift Testing's @Test functions, by the title given or else their name.
const MAX_TESTS = 60;
// Where a match's title is, for the patterns whose title is not in their first group or second.
const TITLE_OF = {
  js: (m) => m[2],
  dart: (m) => m[2],
  ruby: (m) => m[1] ?? m[3] ?? m[4],
  elixir: (m) => m[2],
  swift: (m) => m[1] ?? m[2] ?? m[3],
};
const TESTS = {
  js: /(?<![.\w$])(?:describe|it|test)(?:\.(?:only|skip|todo|concurrent))?\s*\(\s*(['"`])(.*?)\1/g,
  python: /^[ \t]*(?:async\s+)?def\s+(test_\w+)|^[ \t]*class\s+(Test\w*)/gm,
  go: /^func\s+(Test\w+)\s*\(/gm,
  jvm: /@Test\b[^\n]*\n(?:[ \t]*@[^\n]*\n)*[ \t]*(?:(?:public|private|protected|internal|open|override|suspend|final)\s+)*(?:fun|void)\s+(`[^`\n]+`|\w+)/g,
  rust: /#\[(?:tokio::)?test\][^\n]*\n(?:[ \t]*#\[[^\]\n]*\][ \t]*\n)*[ \t]*(?:pub\s+)?(?:async\s+)?fn\s+(\w+)/g,
  dart: /(?<![.\w$])(?:test|group|testWidgets)\s*\(\s*(['"])(.*?)\1/g,
  swift: /^[ \t]*(?:(?:override|public|private|internal|final|static)\s+)*func\s+(test\w*)\s*\(|@Test\b(?:\s*\(\s*"([^"\n]*)"(?:[^()\n]|\([^()\n]*\))*\)|\s*\((?:[^()\n]|\([^()\n]*\))*\))?\s+(?:@\w+\s+)*(?:(?:static|mutating|nonisolated|public|private|internal)\s+)*func\s+(\w+)/gm,
  elixir: /(?<![\w.])(?:test|describe)\s*(?:\(\s*)?(['"])(.*?)\1/g,
  ruby: /^[ \t]*def\s+(test_\w+)|(?<![\w.])(?:RSpec\.)?(?:describe|context|it|test)\s*(?:\(\s*)?(?:(['"])(.*?)\2|([A-Z][\w:]*))/gm,
  csharp: /\[(?:Fact|Theory|Test|TestCase|TestMethod)\b[^\]\n]*\][^\n]*\n(?:[ \t]*\[[^\n]*\n)*[ \t]*(?:(?:public|private|protected|internal|static|async|override|virtual)\s+)*[\w<>?,.[\]]+\s+(\w+)\s*\(/g,
};

function testsOf(lang, text) {
  const pattern = TESTS[lang];
  if (!pattern) return [];
  const titles = [];
  for (const m of text.matchAll(pattern)) {
    const title = (TITLE_OF[lang]?.(m) ?? m[1] ?? m[2]).replace(/^`|`$/g, "").trim();
    if (title && !titles.includes(title)) titles.push(title);
    if (titles.length === MAX_TESTS) break;
  }
  return titles;
}

// The comment a file opens with, as one short line.
function docOf(text) {
  const head = text.replace(/^(#!.*\n|\s*["']use (strict|client|server)["'];?\s*\n|\s*package .*\n)+/, "").trimStart();
  const block = /^\/\*\*?([\s\S]*?)\*\//.exec(head) ?? /^("""|''')([\s\S]*?)\1/.exec(head);
  const lines = block ? block[block.length - 1].split("\n") : head.match(/^((\/\/|#).*\n?)+/)?.[0].split("\n") ?? [];
  const words = lines.map((line) => line.replace(/^\s*(\/\/+!?|#+|\*+)\s?/, "").trim()).filter(Boolean).join(" ");
  return words.slice(0, 240);
}

// A URL as a path with its variable parts as :p, the host when it names one, or null when the
// address is all variable. A host or port that is a variable (http://${host}/orders,
// http://localhost:${PORT}/api) still leaves the path to match.
export function urlOf(raw) {
  let url = raw.replace(/\$\{[^}]*\}|\{[^}]*\}/g, ":p").replace(/[?#].*$/, "").trim();
  let host = null;
  const absolute = /^(?:https?:)?\/\/([^/]*)(.*)$/.exec(url);
  if (absolute) {
    const name = absolute[1].split(":")[0].toLowerCase();
    host = name || null;
    url = absolute[2] || "/";
  }
  if (url.startsWith(":p/")) url = url.slice(2);
  if (!url.startsWith("/")) return host ? { host, path: "/" } : null;
  return { host, path: url.replace(/\/+$/, "") || "/" };
}

function extractJs(path, text) {
  const imports = [];
  for (const m of all(/(?:^|[;\n])\s*import\s+(?:type\s+)?([\w*{}\s,$]+?)\s+from\s+['"]([^'"]+)['"]/g, text)) imports.push({ spec: m[2], names: importNames(m[1]) });
  for (const m of all(/(?:^|[;\n])\s*import\s+['"]([^'"]+)['"]/g, text)) imports.push({ spec: m[1], names: [] });
  for (const m of all(/(?:^|[;\n])\s*export\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g, text)) imports.push({ spec: m[1], names: [] });
  const bound = new Set();
  for (const m of all(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g, text)) {
    imports.push({ spec: m[2], names: [m[1]] });
    bound.add(m[2]);
  }
  for (const m of all(/\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g, text)) if (!bound.has(m[1])) imports.push({ spec: m[1], names: [] });
  const defs = all(/(?:^|\n)\s*export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([\w$]+)/g, text).map((m) => m[1]);
  return { imports, defs: [...new Set(defs)], routes: jsRoutes(path, text), requests: jsRequests(text), mounts: jsMounts(text) };
}

// Routers mounted at a path: Express's app.use("/api", auth, router), Hono's app.route("/api", api),
// Fastify's register(routes, { prefix: "/api" }). The router is the last plain name given.
function jsMounts(text) {
  const mounts = [];
  const add = (prefix, name) => name && mounts.push({ prefix, name: name.split(".")[0] });
  for (const m of all(/\.(?:use|route)\(\s*(['"`])(\/[^'"`]*)\1\s*,([^)]*)\)/g, text)) add(m[2], m[3].split(",").map((one) => one.trim()).filter((one) => /^[\w$.]+$/.test(one)).at(-1));
  for (const m of all(/\.register\(\s*([\w$.]+)\s*,\s*\{[^}]*prefix\s*:\s*(['"`])(\/[^'"`]*)\2/g, text)) add(m[3], m[1]);
  return mounts;
}

function importNames(clause) {
  const names = [];
  const braces = /\{([^}]*)\}/.exec(clause);
  if (braces) for (const part of braces[1].split(",")) {
    const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
    if (name) names.push(name);
  }
  const lead = clause.replace(/\{[^}]*\}/, "").split(",")[0].trim();
  if (lead && !lead.startsWith("*")) names.unshift(lead);
  return names;
}

function jsRoutes(path, text) {
  const lineAt = lineFinder(text);
  const routes = all(/\b(?:app|router|server|fastify|hono|routes|r)\.(get|post|put|patch|delete|all)\(\s*(['"`])(\/[^'"`]*)\2/gi, text)
    .map((m) => ({ m: m[1].toUpperCase() === "ALL" ? "ANY" : m[1].toUpperCase(), p: m[3], line: lineAt(m.index) }));
  const appRoute = /(?:^|\/)app\/(.*?)\/?route\.[cm]?[jt]sx?$/.exec(path);
  if (appRoute) {
    const url = nextPath(appRoute[1]);
    for (const m of all(/export\s+(?:async\s+function|function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g, text)) routes.push({ m: m[1], p: url, line: lineAt(m.index) });
  }
  const pagesApi = /(?:^|\/)pages\/(api\/.*?)\.[cm]?[jt]sx?$/.exec(path);
  if (pagesApi) routes.push({ m: "ANY", p: nextPath(pagesApi[1].replace(/\/index$/, "")), line: 1 });
  return routes;
}

// A Next.js folder path as a URL: groups and slots left out, [id] as :id.
function nextPath(folders) {
  const parts = folders.split("/").filter((part) => part && !/^\(.*\)$/.test(part) && !part.startsWith("@"));
  return `/${parts.map((part) => part.replace(/^\[\.{3}(.+)\]$/, ":$1").replace(/^\[(.+)\]$/, ":$1")).join("/")}`.replace(/\/$/, "") || "/";
}

function jsRequests(text) {
  const lineAt = lineFinder(text);
  const requests = [];
  const add = (method, raw, index) => {
    const url = urlOf(raw);
    if (url) requests.push({ m: method, ...url, line: lineAt(index) });
  };
  for (const m of all(/\b(?:fetch|\$fetch|ofetch|useFetch)\(\s*(['"`])([^'"`]+)\1([^)]*)/g, text)) {
    const method = /method:\s*['"](\w+)['"]/.exec(m[3])?.[1]?.toUpperCase();
    add(METHODS.includes(method) ? method : "ANY", m[2], m.index);
  }
  for (const m of all(/\b(?:axios|ky|got|api|apiClient|client|http|request|instance|\$api)\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2/g, text)) add(m[1].toUpperCase(), m[3], m.index);
  return requests;
}

function extractPython(_path, text) {
  const lineAt = lineFinder(text);
  const imports = [];
  // `from x import (a,\n b)` runs over lines, as Black and Ruff write long imports.
  for (const m of all(/^[ \t]*from\s+(\.*[\w.]*)\s+import\s+(\([^)]*\)|[^\n]*)/gm, text)) {
    const names = m[2].replace(/[()\\]/g, " ").replace(/#.*$/gm, "").split(/[,\n]/).map((name) => name.trim().split(/\s+as\s+/)[0]).filter((name) => /^[\w*]+$/.test(name));
    imports.push({ spec: m[1], names });
  }
  for (const m of all(/^[ \t]*import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)/gm, text)) {
    for (const part of m[1].split(",")) imports.push({ spec: part.trim().split(/\s+as\s+/)[0], names: [] });
  }
  const defs = all(/^(?:async\s+)?(?:def|class)\s+(\w+)/gm, text).map((m) => m[1]).filter((name) => !name.startsWith("_"));
  const routes = [];
  for (const m of all(/@\w+\.(get|post|put|patch|delete|route|api_route)\(\s*['"](\/[^'"]*)['"]([^)]*)\)/g, text)) {
    const listed = /methods\s*=\s*\[\s*['"](\w+)['"]/.exec(m[3])?.[1]?.toUpperCase();
    const method = ["route", "api_route"].includes(m[1]) ? listed ?? "GET" : m[1].toUpperCase();
    routes.push({ m: method, p: m[2].replace(/<(?:\w+:)?(\w+)>/g, ":$1").replace(/\{(\w+)\}/g, ":$1"), line: lineAt(m.index) });
  }
  const requests = [];
  for (const m of all(/\b(?:requests|httpx|client|session|self\.client|self\.session)\.(get|post|put|patch|delete)\(\s*f?(['"])([^'"]+)\2/g, text)) {
    const url = urlOf(m[3]);
    if (url) requests.push({ m: m[1].toUpperCase(), ...url, line: lineAt(m.index) });
  }
  // A FastAPI router's or a Flask blueprint's own prefix, and the routers mounted elsewhere.
  const prefix = /\b(?:APIRouter\([^)]*?\bprefix|Blueprint\([^)]*?\burl_prefix)\s*=\s*['"](\/[^'"]*)['"]/.exec(text)?.[1] ?? "";
  const mounts = all(/\.(?:include_router|register_blueprint)\(\s*([\w.]+)[^)]*?\b(?:url_)?prefix\s*=\s*['"](\/[^'"]*)['"]/g, text).map((m) => ({ prefix: m[2], name: m[1].split(".")[0] }));
  return { imports, defs: [...new Set(defs)], routes, requests, prefix, mounts };
}

// PHP: its `use` lines, its classes, and Symfony's #[Route] attributes or @Route annotations, a
// class's own route being the start of its methods' routes.
function extractPhp(_path, text) {
  const lineAt = lineFinder(text);
  const imports = all(/^use\s+([\w\\]+)(?:\s+as\s+\w+)?\s*;/gm, text).map((m) => ({ spec: m[1], names: [m[1].split("\\").pop()] }));
  const defs = all(/^(?:final\s+|abstract\s+|readonly\s+)*(?:class|interface|trait|enum)\s+(\w+)/gm, text).map((m) => m[1]);
  const classAt = /^(?:final\s+|abstract\s+|readonly\s+)*class\s+\w+/m.exec(text)?.index ?? -1;
  const found = all(/(?:#\[Route\(|@Route\()\s*(?:path:\s*)?['"](\/?[^'"]*)['"]([^\]\n]*)/g, text).map((m) => ({
    p: m[1],
    m: /methods\s*[:=]\s*[\[{]\s*['"](\w+)['"]/.exec(m[2])?.[1]?.toUpperCase() ?? "ANY",
    isPrefix: m.index < classAt,
    line: lineAt(m.index),
  }));
  const prefix = found.find((one) => one.isPrefix)?.p ?? "";
  const routes = found.filter((one) => !one.isPrefix).map((one) => ({ m: one.m, p: `/${[prefix, one.p].join("/").split("/").filter(Boolean).join("/")}`.replace(/\{(\w+)\}/g, ":$1"), line: one.line }));
  return { imports, defs: [...new Set(defs)], routes, requests: [] };
}

// Java and Kotlin: the package a file declares (`namespace`, as its folder need not match it), its
// imports, and what it defines at its top level, Kotlin's functions and values included, as it
// imports those by name too. A static import or a class inside a class names more than a file;
// the resolver tries the shorter names. `refs` are the names its code writes, for the types of its
// own package that it uses with no import: capitalized names, and names written in full
// (com.shop.billing.Invoice). Scala and Groovy are left out.
const JVM_NAME = /(?<![\w.:$])(?:[a-z]\w*\.)*[A-Z]\w*(?:\.[A-Z]\w*)*/g;
const ANNOTATIONS = String.raw`(?:@[\w.:]+(?:\([^)\n]*\))?\s+)*`;
const JAVA_TYPE = new RegExp(String.raw`^${ANNOTATIONS}(?:(?:public|abstract|final|sealed|non-sealed|strictfp)\s+)*(?:class|interface|enum|record|@interface)\s+(\w+)`, "gm");
const KOTLIN_LEAD = String.raw`^${ANNOTATIONS}(?:(?:public|internal|protected|open|abstract|sealed|data|enum|annotation|inner|value|inline|suspend|operator|infix|tailrec|external|expect|actual|const|lateinit)\s+)*`;
// Type parameters, one level of them nested (<T : Comparable<T>>), and the receiver of an extension.
const KOTLIN_TYPE_PARAMS = String.raw`(?:<(?:[^<>]|<[^<>]*>)*>\s*)?`;
const KOTLIN_TYPE = new RegExp(String.raw`${KOTLIN_LEAD}(?:class|interface|object|fun\s+interface)\s+(\w+)`, "gm");
const KOTLIN_FUN = new RegExp(String.raw`${KOTLIN_LEAD}fun\s+(?!interface\b)${KOTLIN_TYPE_PARAMS}(?:[^(=\n]*\.)?(\w+)\s*\(`, "gm");
const KOTLIN_VALUE = new RegExp(String.raw`${KOTLIN_LEAD}(?:val|var)\s+${KOTLIN_TYPE_PARAMS}(?:[^=:\n]*\.)?(\w+)\s*[:=]`, "gm");

function extractJvm(path, text) {
  if (!/\.(java|kts?)$/.test(path)) return { imports: [], defs: [], routes: [], requests: [] };
  const namespace = /^[ \t]*package\s+([\w.]+)/m.exec(text)?.[1] ?? "";
  const imports = all(/^[ \t]*import\s+(?:static\s+)?(\w+(?:\.\w+)*(?:\.\*)?)/gm, text).map((m) => ({ spec: m[1], names: m[1].endsWith(".*") ? [] : [m[1].split(".").pop()] }));
  const defs = path.endsWith(".java")
    ? all(JAVA_TYPE, text).map((m) => m[1])
    : [KOTLIN_TYPE, KOTLIN_FUN, KOTLIN_VALUE].flatMap((pattern) => all(pattern, text)).sort((a, b) => a.index - b.index).map((m) => m[1]);
  return { imports, defs: [...new Set(defs)], routes: [], requests: [], namespace, refs: namesWritten(text, JVM_NAME) };
}

// Rust: the modules a file declares in other files (`mod orders;`, read as `self::orders`), what it
// uses, and its public items. Only the lines at the file's top level count: a `use super::*` in an
// inline `mod tests { }` means the file itself, not the module above it.
const RUST_LEAD = String.raw`^(?:#\[[^\]\n]*\]\s*)*(?:pub(?:\([^)]*\))?\s+)?`;
const RUST_ITEM = new RegExp(String.raw`^(?:#\[[^\]\n]*\]\s*)*pub(?:\([^)]*\))?\s+(?:(?:async|const|unsafe|extern\s+"[^"]*")\s+)*(?:fn|struct|enum|trait|type|const|static|mod|union)\s+(\w+)`, "gm");

function extractRust(_path, text) {
  const found = [
    ...all(new RegExp(String.raw`${RUST_LEAD}mod\s+(\w+)\s*;`, "gm"), text).map((m) => ({ index: m.index, paths: [`self::${m[1]}`] })),
    ...all(new RegExp(String.raw`${RUST_LEAD}use\s+([^;]+);`, "gm"), text).filter((m) => isUseTree(m[1])).map((m) => ({ index: m.index, paths: usePaths(m[1]) })),
    ...all(new RegExp(String.raw`${RUST_LEAD}extern\s+crate\s+(\w+)`, "gm"), text).map((m) => ({ index: m.index, paths: [m[1]] })),
  ].sort((a, b) => a.index - b.index);
  const imports = found.flatMap((one) => one.paths).map((spec) => ({ spec, names: spec.endsWith("::*") ? [] : [spec.split("::").pop()] }));
  return { imports, defs: [...new Set(all(RUST_ITEM, text).map((m) => m[1]))], routes: [], requests: [] };
}

// Whether text after `use` is a use tree, and not a line of prose in a string that starts with it:
// names, ::, braces, commas and *, with no two words side by side but for `as`.
const isUseTree = (tree) => /^[\w:{},*\s]+$/.test(tree) && !/\w\s+\w/.test(tree.replace(/\s+as\s+\w+/g, ""));

// A use tree as the paths it names: `a::{b, c::{self, d}} as e` is a::b, a::c and a::c::d.
function usePaths(tree) {
  const plain = tree.replace(/\s+as\s+\w+/g, "").replace(/\s+/g, "").replace(/^::/, "");
  const open = plain.indexOf("{");
  if (open < 0) return plain ? [plain] : [];
  const prefix = plain.slice(0, open);
  const parts = [];
  let depth = 0;
  let start = open + 1;
  for (let i = start; i < plain.lastIndexOf("}"); i += 1) {
    if (plain[i] === "{") depth += 1;
    else if (plain[i] === "}") depth -= 1;
    else if (plain[i] === "," && depth === 0) {
      parts.push(plain.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(plain.slice(start, plain.lastIndexOf("}")));
  return parts.flatMap(usePaths).map((path) => (path === "self" ? prefix.replace(/::$/, "") : `${prefix}${path}`)).filter(Boolean);
}

// Dart: the URIs a file imports, exports or holds as a part (`part of` names the library, not a
// file), with the names a `show` gives, and what it defines at its top level, private names (_x)
// left out. Only lines at the file's top level count, as Dart allows no statements there: a line
// that starts unindented with a name and its parameters is a function.
const DART_TYPE = /^(?:@[\w.]+(?:\([^)\n]*\))?\s+)*(?:(?:abstract|sealed|base|final|interface|mixin)\s+)*(?:class|mixin|enum|typedef|extension(?:\s+type)?)\s+(?!on\b)([A-Za-z]\w*)/gm;
// What a top-level line holds before its first parenthesis, read in one pass: the function's name
// is its last word, after a return type (and before type parameters) if it has them.
const DART_FUNCTION = /^(?!(?:import|export|part|library|class|mixin|enum|typedef|extension|abstract|sealed|base|final|interface|const|var|late|return|if|for|while|switch)\b)(?=[A-Za-z_])([^\n(=;{}"'/]*)\(/gm;

function extractDart(_path, text) {
  const imports = all(/^[ \t]*(?:import|export|part)\s+(['"])([^'"]+)\1([^;]*);/gm, text).map((m) => ({ spec: m[2], names: /\bshow\s+([\w\s,]+)/.exec(m[3])?.[1].split(",").map((name) => name.trim()).filter(Boolean) ?? [] }));
  const types = all(DART_TYPE, text).map((m) => ({ index: m.index, name: m[1] }));
  const functions = all(DART_FUNCTION, text).map((m) => ({ index: m.index, name: dartFunctionName(m[1]) })).filter((one) => one.name);
  const defs = [...types, ...functions].sort((a, b) => a.index - b.index).map((one) => one.name);
  return { imports, defs: [...new Set(defs)], routes: [], requests: [] };
}

// The name of a function from what comes before its parameters (`Future<List<Order>> load`, `T
// first<T>`), or null when that is not a return type and a public name.
function dartFunctionName(head) {
  let rest = head.trimEnd();
  if (rest.endsWith(">")) {
    let depth = 0;
    let at = rest.length - 1;
    for (; at >= 0; at -= 1) {
      depth += rest[at] === ">" ? 1 : rest[at] === "<" ? -1 : 0;
      if (depth === 0) break;
    }
    rest = rest.slice(0, Math.max(at, 0)).trimEnd();
  }
  const cut = Math.max(rest.lastIndexOf(" "), rest.lastIndexOf("\t"));
  const name = rest.slice(cut + 1);
  return /^[A-Za-z]\w*$/.test(name) && /^[\w<>?,.[\] \t]*$/.test(rest.slice(0, cut + 1)) ? name : null;
}

// C#: the namespaces a file declares, file-scoped or in blocks, its usings, the types it defines,
// and the names it writes. A C# file mostly names types without a line per file, so its links
// come from those names (`refs`), looked up under the namespaces in its scope. Each type is also
// kept by its full name (`declares`), under the namespace declared last above it.
const CSHARP_TYPE = /^[ \t]*(?:\[[^\]\n]*\]\s*)*(?:(?:public|internal|private|protected|static|sealed|abstract|partial|readonly|file|unsafe|new|ref)\s+)*(?:class|interface|struct|enum|record(?:\s+(?:class|struct))?|delegate\s+[\w<>?,.[\]]+)\s+([A-Za-z_]\w*)/gm;

function extractCsharp(_path, text) {
  const namespaces = all(/^[ \t]*namespace\s+([\w.]+)/gm, text).map((m) => ({ index: m.index, name: m[1] }));
  const usings = all(/^[ \t]*(global\s+)?using\s+(static\s+)?(?:(\w+)\s*=\s*)?([\w.]+)\s*;/gm, text)
    .map((m) => ({ name: m[4], ...(m[1] && { isGlobal: true }), ...(m[2] && { isStatic: true }), ...(m[3] && { alias: m[3] }) }));
  const types = all(CSHARP_TYPE, text).map((m) => ({ name: m[1], namespace: namespaces.findLast((one) => one.index < m.index)?.name ?? "" }));
  return {
    imports: usings.map((one) => ({ spec: one.name, names: one.alias ? [one.alias] : [] })),
    defs: [...new Set(types.map((one) => one.name))],
    routes: [],
    requests: [],
    namespaces: [...new Set(namespaces.map((one) => one.name))],
    usings,
    declares: [...new Set(types.map((one) => (one.namespace ? `${one.namespace}.${one.name}` : one.name)))],
    refs: namesWritten(text),
  };
}

// Ruby: what a file requires (a require_relative as a path from its folder, "./x"), and the classes
// and modules it opens, by their full names with their nesting (`module Orders` around `class
// Checkout` is Orders::Checkout), read from how far each line is indented. `opens` holds them
// innermost first, the scopes its names are looked up in; `refs` the names its code writes, other
// than those it opens, and the classes its Rails associations name (has_many :orders is Order).
// A config/routes.rb, or a file under config/routes/, holds its routes, each with the controller and
// action that answer it, and the files it draws; a controller its actions, each a `def` with its line.
function extractRuby(path, text) {
  const imports = [];
  for (const m of all(/^[ \t]*require(_relative)?\s*(?:\(\s*)?['"]([^'"]+)['"]/gm, text)) imports.push({ spec: m[1] && !m[2].startsWith(".") ? `./${m[2]}` : m[2], names: [] });
  const open = [];
  const opened = [];
  for (const m of all(/^([ \t]*)(?:class|module)\s+(::)?([A-Z][\w]*(?:::[A-Z]\w*)*)/gm, text)) {
    const indent = m[1].replace(/\t/g, "  ").length;
    while (open.length && open.at(-1).indent >= indent) open.pop();
    const name = m[2] || !open.length ? m[3] : `${open.at(-1).name}::${m[3]}`;
    open.push({ indent, name });
    opened.push(name);
  }
  const names = [...new Set(opened)];
  const lineAt = lineFinder(text);
  const routing = /(^|\/)config\/routes(\.rb$|\/)/.test(path) ? railsRoutesOf(text, !/(^|\/)config\/routes\.rb$/.test(path)) : null;
  return {
    imports,
    defs: names,
    routes: routing?.routes ?? [],
    requests: [],
    ...(routing?.draws.length && { draws: routing.draws }),
    ...(/_controller\.rb$/.test(path) && { actions: all(/^[ \t]*def\s+(\w+[?!]?)/gm, text).map((m) => ({ name: m[1], line: lineAt(m.index) })) }),
    declares: names,
    opens: [...names].sort((a, b) => b.split("::").length - a.split("::").length),
    // Opening a class or module again is no use of it: a file under `module Admin` writes Admin
    // without needing any other file that opens it. Its superclass after < still counts.
    refs: [...new Set([...namesWritten(text.replace(/^([ \t]*(?:class|module)\s+)(?:::)?[A-Z][\w:]*/gm, "$1")), ...associationsOf(text)])],
  };
}

// A Rails model's associations, as the class each names: `class_name:` when given, else the symbol
// camelized, singularized first for has_many and has_and_belongs_to_many (:line_items is LineItem).
// A polymorphic one names no class. Only lines of code count, as each call starts its line.
const ASSOCIATION = /^[ \t]*(has_many|has_one|belongs_to|has_and_belongs_to_many)\s*(?:\(\s*)?:(\w+)([^\n]*)/gm;

function associationsOf(text) {
  const classes = [];
  for (const m of all(ASSOCIATION, text)) {
    if (/\bpolymorphic:\s*true\b|:polymorphic\s*=>\s*true\b/.test(m[3])) continue;
    const named = /(?:\bclass_name:|:class_name\s*=>)\s*['"](?:::)?([A-Z][\w:]*)['"]/.exec(m[3])?.[1];
    const isPlural = m[1] === "has_many" || m[1] === "has_and_belongs_to_many";
    classes.push(named ?? camelize(isPlural ? singularOf(m[2]) : m[2]));
  }
  return classes;
}

// Rails' routes, read line by line with the blocks around each line: `namespace` and `scope` put a
// path before their routes and a folder before their controllers; `resources` and `resource` stand
// for their actions' routes, and in their block routes go under the record (`/orders/:order_id`),
// or under `member` or `collection`. Each route is { m, p, line, controller, action }, the controller
// by its path under app/controllers (admin/reports). A mounted engine or Rack app (`mount
// Sidekiq::Web => "/sidekiq"`, `mount Blog::Engine, at: "/blog"`) is { m: "ANY", p, line, isMount },
// answering every path under its own. A `draw` (`draw(:admin)`, `draw "admin/billing"`) is
// { name, line, path, module, res }: the file config/routes/<name>.rb, read in its place with the
// path, controller folder and resource (`res`: its controller, member and collection paths) around
// it. A file under config/routes/ is read as if a resource (AROUND) may stand around its draw: a
// route that needs it is left marked, `under` its "member" or "collection" path, or `ofResource`
// for its controller, for the draw to fill in. `concern` and `constraints` options are not read; a block the
// reader does not know keeps the one around it.
const RESOURCE_ROUTES = [["GET", false, "", "index"], ["GET", false, "/new", "new"], ["POST", false, "", "create"], ["GET", true, "", "show"], ["GET", true, "/edit", "edit"], ["PATCH", true, "", "update"], ["PUT", true, "", "update"], ["DELETE", true, "", "destroy"]];
const ROUTE_VERBS = new Set(["get", "post", "put", "patch", "delete", "match"]);
const urlOfParts = (...parts) => `/${parts.join("/").replace(/\([^)]*\)/g, "").split("/").filter(Boolean).join("/")}`;

const AROUND = { controller: "", member: "", collection: "", isAround: true };

function railsRoutesOf(text, isDrawn) {
  const routes = [];
  const draws = [];
  const stack = [{ path: "", module: "", res: isDrawn ? AROUND : null, under: null }];
  text.split("\n").forEach((raw, at) => {
    const code = raw.replace(/(^|\s)#(?!\{).*$/, "");
    const m = /^\s*(\w+)\s*\(?\s*(.*?)\)?\s*$/.exec(code);
    if (!m) return;
    const [, word, rest] = m;
    const here = stack.at(-1);
    if (word === "end") {
      if (stack.length > 1) stack.pop();
      return;
    }
    const isBlock = /\bdo(\s*\|[^|]*\|)?$/.test(rest) || /^(if|unless|case|while|until|begin|def)$/.test(word);
    const found = routeLine(here, word, rest.replace(/\s*\bdo(\s*\|[^|]*\|)?$/, ""), at + 1);
    routes.push(...found.routes.map((route) => (here.under && !route.under ? { ...route, under: here.under } : route)));
    if (found.draw) draws.push(found.draw);
    if (isBlock) stack.push(found.inside ?? here);
  });
  return { routes, draws };
}

// The routes one line declares, and what a block it opens puts around the lines in it.
function routeLine(here, word, rest, line) {
  if (word === "namespace") {
    const name = valueOf(rest.split(",")[0]);
    return { routes: [], inside: { path: urlOfParts(here.path, optionOf(rest, "path") ?? name), module: joinFolders(here.module, name), res: null } };
  }
  if (word === "scope") {
    const path = /^(['"])([^'"]*)\1/.exec(rest)?.[2] ?? optionOf(rest, "path") ?? "";
    return { routes: [], inside: { path: urlOfParts(here.path, path), module: joinFolders(here.module, optionOf(rest, "module") ?? ""), res: null } };
  }
  if ((word === "member" || word === "collection") && here.res) return { routes: [], inside: { ...here, path: here.res[word], under: here.res.isAround ? word : here.under } };
  if (word === "resources" || word === "resource") return resourceRoutes(here, word === "resource", rest, line);
  if (word === "root") {
    const target = /^(?:(?:\bto:|:to\s*=>)\s*)?["']([\w/]+)#(\w+)["']/.exec(rest);
    return { routes: target ? [{ m: "GET", p: urlOfParts(here.path), line, controller: joinFolders(here.module, target[1]), action: target[2] }] : [] };
  }
  if (ROUTE_VERBS.has(word)) return { routes: verbRoutes(here, word, rest, line) };
  if (word === "draw") {
    const name = /^[:"']([\w/]+)/.exec(rest)?.[1];
    return { routes: [], draw: name && { name, line, path: here.path, module: here.module, res: here.res } };
  }
  if (word === "mount") {
    const at = /=>\s*["']([^"']*)["']/.exec(rest)?.[1] ?? optionOf(rest, "at");
    return { routes: at ? [{ m: "ANY", p: urlOfParts(here.path, at), line, isMount: true }] : [] };
  }
  return { routes: [] };
}

// `resources :orders` (and `:orders, :items`) as its seven actions, `resource :profile` as its six
// (no index, no :id, ProfilesController), narrowed by only: and except:, renamed by controller:,
// path: and param:. Its block goes under the first one named.
function resourceRoutes(here, isSingular, rest, line) {
  const names = all(/:(\w+)/g, rest.split(/(?:^|,)\s*(?:\w+:(?!:)|:\w+\s*=>)/)[0]).map((m) => m[1]);
  const only = listOf(optionOf(rest, "only", true));
  const except = listOf(optionOf(rest, "except", true)) ?? [];
  const param = optionOf(rest, "param") ?? "id";
  const routes = [];
  let inside = null;
  for (const name of names) {
    const controller = joinFolders(here.module, optionOf(rest, "controller") ?? (isSingular ? pluralOf(name) : name));
    const collection = urlOfParts(here.path, optionOf(rest, "path") ?? name);
    const member = isSingular ? collection : `${collection}/:${param}`;
    for (const [m, isMember, after, action] of RESOURCE_ROUTES) {
      if ((isSingular && action === "index") || (only && !only.includes(action)) || except.includes(action)) continue;
      routes.push({ m, p: `${isMember ? member : collection}${after}`, line, controller, action });
    }
    inside ??= { path: isSingular ? collection : `${collection}/:${singularOf(name)}_${param}`, module: here.module, res: { controller, member, collection } };
  }
  return { routes, inside };
}

// get, post, put, patch, delete and match (with via:): to a "controller#action" given by to: or =>,
// or in a resource's block to an action of its controller by name (`post :refund`), on: putting it
// under the record or its collection.
function verbRoutes(here, word, rest, line) {
  const target = /(?:\bto:\s*|:to\s*=>\s*|=>\s*)["']([\w/]+)#(\w+)["']/.exec(rest);
  const first = /^(['"])([^'"]*)\1|^:(\w+)/.exec(rest);
  if (!first || (!target && !here.res)) return [];
  const segment = first[2] ?? first[3];
  const on = optionOf(rest, "on");
  const base = here.res && (on === "member" || on === "collection") ? here.res[on] : here.path;
  const controller = target ? joinFolders(here.module, target[1]) : here.res.controller;
  const action = target ? target[2] : segment.split("/").filter(Boolean).pop()?.replace(/\W/g, "");
  if (!action) return [];
  const via = word === "match" ? listOf(optionOf(rest, "via", true)) ?? [] : [word];
  const methods = via.includes("all") ? ["ANY"] : via.map((one) => one.toUpperCase()).filter((one) => METHODS.includes(one));
  const marks = { ...(!target && here.res.isAround && { ofResource: true }), ...(here.res?.isAround && (on === "member" || on === "collection") && { under: on }) };
  return methods.map((m) => ({ m, p: urlOfParts(base, segment), line, controller, action, ...marks }));
}

// An option's value as written after `key:` or `:key =>`: a symbol or string's text, or with
// `isRaw` the text of a list as well.
function optionOf(rest, key, isRaw = false) {
  const raw = new RegExp(`(?:\\b${key}:\\s*|:${key}\\s*=>\\s*)(\\[[^\\]]*\\]|%[iw]\\[[^\\]]*\\]|:\\w+|"[^"]*"|'[^']*')`).exec(rest)?.[1];
  if (raw === undefined) return null;
  return isRaw ? raw : valueOf(raw);
}

const valueOf = (raw) => raw.trim().replace(/^:/, "").replace(/^(['"])(.*)\1$/, "$2");
const listOf = (raw) => (raw === null ? null : raw.replace(/^%[iw]/, "").replace(/[[\]]/g, "").split(/[\s,]+/).filter(Boolean).map(valueOf));
const joinFolders = (...parts) => parts.join("/").split("/").filter(Boolean).join("/");
const pluralOf = (word) => (/[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`);

const camelize = (word) => word.split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("");

// A plural English word made singular, as Rails' own inflections do for the usual model names: a
// few irregular and uncountable words, then the common endings. Only the last word of line_items
// changes.
const IRREGULAR = { people: "person", men: "man", women: "woman", children: "child", mice: "mouse", geese: "goose", oxen: "ox", teeth: "tooth", feet: "foot", criteria: "criterion", data: "datum", media: "medium", indices: "index", matrices: "matrix", vertices: "vertex", analyses: "analysis", crises: "crisis", theses: "thesis", shoes: "shoe", movies: "movie" };
const UNCOUNTABLE = new Set(["equipment", "information", "rice", "money", "species", "series", "fish", "sheep", "news", "jeans", "police", "metadata", "feedback", "staff"]);
const SINGULAR_ENDINGS = [
  [/(quiz)zes$/, "$1"],
  [/([^aeiouy]|qu)ies$/, "$1y"],
  [/(alias|status|bus|campus|virus|bonus|census)es$/, "$1"],
  [/(x|ch|ss|sh|zz)es$/, "$1"],
  [/(hive)s$/, "$1"],
  [/([lr])ves$/, "$1f"],
  [/([^f])ves$/, "$1fe"],
  [/(o)es$/, "$1"],
  [/(ss|us|is)$/, "$1"],
  [/s$/, ""],
];

export function singularOf(plural) {
  const at = plural.lastIndexOf("_") + 1;
  const last = plural.slice(at);
  if (UNCOUNTABLE.has(last)) return plural;
  const ending = SINGULAR_ENDINGS.find(([pattern]) => pattern.test(last));
  return plural.slice(0, at) + (IRREGULAR[last] ?? (ending ? last.replace(...ending) : last));
}

// Elixir: the modules a file defines, nested ones by their full name (read from indentation), and
// what it aliases, imports, uses and requires (`alias A.B.{C, D}` is A.B.C and A.B.D). Names are
// written in full or short after an alias, so `aliases` holds each short name with its full one: an
// alias's last part or its `as:`, and a nested module's first part, which Elixir aliases inside the
// module around it. `prefixes` are the modules a Phoenix router's scopes put before the controllers
// they name (`scope "/", ShopWeb do`). `refs` are the names its code writes, its alias lines, module
// lines and @moduledoc and @doc text left out.
function extractElixir(_path, text) {
  const modules = [];
  const open = [];
  for (const m of all(/^([ \t]*)(?:defmodule|defprotocol)\s+((?:__MODULE__|[A-Z]\w*)(?:\.[A-Z]\w*)*)\s*(?:,|do\b)/gm, text)) {
    const indent = m[1].replace(/\t/g, "  ").length;
    while (open.length && open.at(-1).indent >= indent) open.pop();
    const parent = open.at(-1)?.name;
    const isSelf = m[2].startsWith("__MODULE__");
    const name = isSelf ? `${parent ?? ""}${m[2].slice("__MODULE__".length)}`.replace(/^\./, "") : parent ? `${parent}.${m[2]}` : m[2];
    open.push({ indent, name });
    modules.push({ index: m.index, name, ...(parent && !isSelf && { short: m[2].split(".")[0], parent }) });
  }
  const aliases = modules.filter((one) => one.short).map((one) => ({ short: one.short, full: `${one.parent}.${one.short}` }));
  const imports = [];
  for (const m of all(/^[ \t]*(alias|import|use|require)\s+((?:__MODULE__|[A-Z]\w*)(?:\.[A-Z]\w*)*)(?:\.\{([^}]*)\})?(?:\s*,\s*as:\s*([A-Z]\w*))?/gm, text)) {
    const around = modules.findLast((one) => one.index < m.index)?.name ?? "";
    const base = m[2].replace(/^__MODULE__/, around);
    const fulls = m[3] ? m[3].split(",").map((one) => one.trim()).filter((one) => /^[A-Z][\w.]*$/.test(one)).map((one) => `${base}.${one}`) : [base];
    for (const full of fulls) {
      const short = m[1] === "alias" ? (m[4] ?? full.split(".").pop()) : null;
      if (short) aliases.push({ short, full });
      imports.push({ spec: full, names: short ? [short] : [] });
    }
  }
  const code = text
    .replace(/@(?:module)?doc\s+(?:~[sS])?("""|''')[\s\S]*?\1/g, "")
    .replace(/@(?:module)?doc\s+"(?:[^"\\\n]|\\.)*"/g, "")
    .replace(/^[ \t]*(?:alias|use|require)\s.*$/gm, "")
    .replace(/^([ \t]*(?:defmodule|defprotocol)\s+)[\w.]+/gm, "$1");
  const names = [...new Set(modules.map((one) => one.name))];
  return {
    imports,
    defs: names,
    routes: [],
    requests: [],
    declares: names,
    aliases,
    prefixes: [...new Set(all(/\bscope\s+(?:(['"])[^'"\n]*\1\s*,\s*)?([A-Z]\w*(?:\.[A-Z]\w*)*)\s*(?:,|do\b)/g, text).map((m) => m[2]))],
    refs: namesWritten(code),
  };
}

// Swift: the modules a file imports, the types and functions it defines at its top level (`types`
// holds those other files can see, private and fileprivate ones left out), and the names it writes.
// `extension Order` uses Order; it does not define it. A Swift file sees the types of its own module
// and of the modules it imports, so the resolver keeps each type under its module's name.
const SWIFT_DEF = /^(?:@\w+(?:\([^)\n]*\))?\s+)*((?:(?:public|package|internal|private|fileprivate|open|final|indirect|nonisolated|distributed)\s+)*)(?:class|struct|enum|protocol|actor|typealias|func)\s+([A-Za-z_]\w*)/gm;

function extractSwift(_path, text) {
  const imports = all(/^[ \t]*(?:@testable\s+)?(?:@_exported\s+)?import\s+(?:(?:struct|class|enum|protocol|typealias|func|let|var)\s+)?([A-Za-z_]\w*)/gm, text).map((m) => ({ spec: m[1], names: [] }));
  const found = all(SWIFT_DEF, text);
  const defs = [...new Set(found.map((m) => m[2]))];
  const types = [...new Set(found.filter((m) => !/\b(?:private|fileprivate)\b/.test(m[1])).map((m) => m[2]))];
  return { imports, defs, routes: [], requests: [], types, refs: namesWritten(text) };
}

// The capitalized names a file's code writes, dotted or :: names whole (Orders.Checkout,
// Orders::Checkout), each once, with those on comment lines and on its using, namespace and import
// lines left out.
// `pattern` may widen what counts as a name, as Java and Kotlin's names written in full do.
const NAME = /(?<![\w.:$])[A-Z]\w*(?:(?:\.|::)[A-Z]\w*)*/g;
export function namesWritten(text, pattern = NAME) {
  const names = new Set();
  for (const line of text.split("\n")) {
    if (/^\s*(?:\/\/|\/?\*|#|(?:global\s+)?using\s+(?:static\s+)?[\w.]+\s*[;=]|namespace\s|import\s|@testable\s)/.test(line)) continue;
    const code = line.replace(/(?:^|\s)\/\/.*$/, "");
    for (const m of code.matchAll(pattern)) names.add(m[0]);
  }
  return [...names];
}

function extractGo(_path, text) {
  const lineAt = lineFinder(text);
  const imports = [];
  for (const m of all(/^import\s+(?:\w+\s+)?"([^"]+)"/gm, text)) imports.push({ spec: m[1], names: [] });
  for (const block of all(/^import\s*\(([\s\S]*?)\)/gm, text)) for (const m of all(/"([^"]+)"/g, block[1])) imports.push({ spec: m[1], names: [] });
  const defs = all(/^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)/gm, text).map((m) => m[1]);
  const routes = [];
  for (const m of all(/\.(?:HandleFunc|Handle)\(\s*"(?:(GET|POST|PUT|PATCH|DELETE)\s+)?(\/[^"]*)"/g, text)) routes.push({ m: m[1] ?? "ANY", p: m[2], line: lineAt(m.index) });
  for (const m of all(/\.(GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete)\(\s*"(\/[^"]*)"/g, text)) routes.push({ m: m[1].toUpperCase(), p: m[2].replace(/\{(\w+)\}/g, ":$1"), line: lineAt(m.index) });
  const requests = [];
  for (const m of all(/http\.(Get|Post)\(\s*"([^"]+)"/g, text)) {
    const url = urlOf(m[2]);
    if (url) requests.push({ m: m[1].toUpperCase(), ...url, line: lineAt(m.index) });
  }
  for (const m of all(/http\.NewRequest(?:WithContext)?\([^,]*?"?(\w+)"?,\s*"([^"]+)"/g, text)) {
    const url = urlOf(m[2]);
    if (url) requests.push({ m: METHODS.includes(m[1].toUpperCase()) ? m[1].toUpperCase() : "ANY", ...url, line: lineAt(m.index) });
  }
  return { imports, defs: [...new Set(defs)], routes, requests };
}
