import { extractCsharp } from "./extract/csharp.js";
import { extractDart } from "./extract/dart.js";
import { extractElixir } from "./extract/elixir.js";
import { extractGo } from "./extract/go.js";
import { extractJs } from "./extract/js.js";
import { extractJvm } from "./extract/jvm.js";
import { extractPhp } from "./extract/php.js";
import { extractPython } from "./extract/python.js";
import { extractRuby } from "./extract/ruby.js";
import { extractRust } from "./extract/rust.js";
import { extractSwift } from "./extract/swift.js";

export { singularOf } from "./extract/inflect.js";
export { namesWritten, urlOf } from "./extract/text.js";

const JS = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts", "vue", "svelte", "astro"];
const LANGS = { python: ["py"], go: ["go"], rust: ["rs"], jvm: ["java", "kt", "kts", "scala", "groovy"], ruby: ["rb"], php: ["php"], csharp: ["cs"], swift: ["swift"], elixir: ["ex", "exs"], dart: ["dart"], shell: ["sh", "bash", "zsh"], sql: ["sql"] };

export function langOf(path) {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  if (JS.includes(ext)) return "js";
  for (const [lang, exts] of Object.entries(LANGS)) if (exts.includes(ext)) return lang;
  return null;
}

export function extract(path, text) {
  const lang = langOf(path);
  const by = { js: extractJs, python: extractPython, go: extractGo, php: extractPhp, jvm: extractJvm, rust: extractRust, dart: extractDart, csharp: extractCsharp, ruby: extractRuby, elixir: extractElixir, swift: extractSwift }[lang];
  const found = by ? by(path, text) : { imports: [], defs: [], routes: [], requests: [] };
  return { lang, doc: docOf(text), prefix: "", mounts: [], ...found, tests: testsOf(lang, text), programs: programsOf(lang, text) };
}

const MAX_PROGRAMS = 20;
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

function isInComment(text, index) {
  const before = text.slice(text.lastIndexOf("\n", index - 1) + 1, index);
  return /^\s*(?:\/\/|#|\/?\*)/.test(before) || /(?:^|\s)\/\/\s/.test(before);
}

const MAX_TESTS = 60;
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

function docOf(text) {
  const head = text.replace(/^(#!.*\n|\s*["']use (strict|client|server)["'];?\s*\n|\s*package .*\n)+/, "").trimStart();
  const block = /^\/\*\*?([\s\S]*?)\*\//.exec(head) ?? /^("""|''')([\s\S]*?)\1/.exec(head);
  const lines = block ? block[block.length - 1].split("\n") : head.match(/^((\/\/|#).*\n?)+/)?.[0].split("\n") ?? [];
  const words = lines.map((line) => line.replace(/^\s*(\/\/+!?|#+|\*+)\s?/, "").trim()).filter(Boolean).join(" ");
  return words.slice(0, 240);
}
