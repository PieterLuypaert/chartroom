import { dirOf, joinPath } from "./paths.js";
import { packageOf } from "./packages.js";

// SvelteKit writes the paths of $lib to a folder git leaves out; Vite and Nuxt keep those of @/ and ~/ in code. Nuxt 4 has them in app/.
const IN_APP = /^(?:[~@#]\/|\$lib(?:\/|$))/;
const CONFIG = /(?:^|\/)(?:vite|nuxt|svelte|astro|next|vue|webpack)\.config\.[cm]?[jt]s$/;

export const appsIn = (files, packages) => [...new Set([...packages, ...files.filter((file) => CONFIG.test(file.path)).map((file) => dirOf(file.path))])].map((dir) => ({ dir }));

export function resolveJs(file, spec, jsFile, aliases, apps) {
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
  if (IN_APP.test(spec)) {
    const wanted = spec.startsWith("$lib") ? [`src/lib${spec.slice(4)}`] : ["src/", "", "app/"].map((root) => `${root}${spec.slice(2)}`);
    for (const dir of [...apps.map((app) => app.dir), file.repo]) {
      const found = wanted.map((path) => jsFile(joinPath(dir, path))).find(Boolean);
      if (found) return { files: [found], pkg: null };
    }
    return { files: [], pkg: null };
  }
  return { files: [], pkg: packageOf(spec, "js") };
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
