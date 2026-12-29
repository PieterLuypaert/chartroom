import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join, relative } from "node:path";
import { extract, langOf } from "./extract.js";
import { connect } from "./connect.js";
import { git } from "./git.js";
import { resolverFor } from "./resolve.js";
import { csprojOf } from "./resolve/csharp.js";
import { dartPackageOf } from "./resolve/dart.js";
import { goModulesOf } from "./resolve/go.js";
import { aliasesOf } from "./resolve/js.js";
import { dirOf } from "./resolve/paths.js";
import { psr4Of } from "./resolve/php.js";
import { cargoCrateOf } from "./resolve/rust.js";
import { uncommittedIn } from "./uncommitted.js";

const SKIPPED = new Set(["node_modules", "vendor", "dist", ".next", ".nuxt", ".svelte-kit", "__pycache__", ".chartroom", ".git"]);
const SKIPPED_WITHOUT_GIT = new Set(["build", "out", "target", "coverage", ".turbo", ".cache", ".venv", "venv"]);
const READ_AT_ONCE = 64;

const isSkipped = (path, isPlain) => path.split("/").some((part) => SKIPPED.has(part) || (isPlain && SKIPPED_WITHOUT_GIT.has(part))) || /\.(min\.js|map)$/.test(path) || /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(path);

async function reposOf(root) {
  const top = await git(root, ["rev-parse", "--show-toplevel"]);
  if (top.ok && !(await isHome(top.out))) return [{ path: "", dir: root }];
  const repos = [];
  for (const one of await readdir(root, { withFileTypes: true })) {
    if (!one.isDirectory() || SKIPPED.has(one.name)) continue;
    const dir = join(root, one.name);
    if (await isRepo(dir)) repos.push({ path: one.name, dir });
    else for (const two of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (two.isDirectory() && !SKIPPED.has(two.name) && (await isRepo(join(dir, two.name)))) repos.push({ path: `${one.name}/${two.name}`, dir: join(dir, two.name) });
    }
  }
  return [...repos, { path: "", dir: root, isPlain: true }];
}

// Dotfiles kept in git make a repository of the home folder, which knows nothing of the projects in it.
const isHome = async (top) => top === (await realpath(homedir()).catch(() => homedir()));

const isRepo = (dir) => stat(join(dir, ".git")).then(() => true, () => false);

async function pathsIn(repo, repos) {
  if (repo.isPlain) return walk(repo.dir, "", repos);
  const [listed, staged] = await Promise.all([
    git(repo.dir, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]),
    git(repo.dir, ["ls-files", "-z", "--stage"]),
  ]);
  if (!listed.ok || !staged.ok) throw new Error(`git could not list the files in ${repo.dir}: ${listed.err || staged.err}`);
  const submodules = new Set(staged.raw.split("\0").filter((entry) => entry.startsWith("160000 ")).map((entry) => entry.slice(entry.indexOf("\t") + 1)));
  const paths = [];
  for (const path of new Set(listed.raw.split("\0").filter(Boolean))) {
    if (!path.endsWith("/") && !submodules.has(path)) { paths.push(path); continue; }
    const name = path.replace(/\/$/, "");
    const full = repo.path ? `${repo.path}/${name}` : name;
    if (isSkipped(full, false)) continue;
    const dir = join(repo.dir, name);
    if (await isRepo(dir)) repos.push({ path: full, dir });
    else leftOut(full, new Error("its repository is not checked out"));
  }
  return paths;
}

const leftOut = (path, error) => console.log(`chartroom: ${path} was left out: ${error.message}`);

async function walk(dir, prefix, repos) {
  const out = [];
  const entries = await readdir(join(dir, prefix), { withFileTypes: true }).catch((error) => {
    if (!prefix) throw error;
    leftOut(prefix, error);
    return [];
  });
  for (const entry of entries) {
    if (SKIPPED.has(entry.name) || SKIPPED_WITHOUT_GIT.has(entry.name) || entry.name.startsWith(".")) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (repos.some((repo) => repo.path === path)) continue;
      const child = join(dir, path);
      if (await isRepo(child)) repos.push({ path, dir: child });
      else out.push(...(await walk(dir, path, repos)));
    } else out.push(path);
  }
  return out;
}

async function readText(root, path) {
  const info = await stat(join(root, path)).catch(() => null);
  if (!info?.isFile()) return null;
  try {
    const text = await readFile(join(root, path), "utf8");
    return text.includes("\0") ? null : text;
  } catch (error) {
    leftOut(path, error);
    return null;
  }
}

// Visual Studio starts a file with a byte order mark, which hides the start of its first line.
const withoutMark = (text) => text.replace(/^\uFEFF/, "");

async function inBatches(items, work) {
  const out = [];
  for (let start = 0; start < items.length; start += READ_AT_ONCE) out.push(...(await Promise.all(items.slice(start, start + READ_AT_ONCE).map(work))));
  return out;
}

async function listedIn(root) {
  const repos = await reposOf(root);
  const listed = [];
  const configs = [];
  for (const repo of repos) {
    for (const path of await pathsIn(repo, repos)) {
      const full = repo.path ? `${repo.path}/${path}` : path;
      if (isSkipped(full, repo.isPlain)) continue;
      if (/(^|\/)((tsconfig[\w.-]*|jsconfig|composer|package)\.json|go\.mod|Cargo\.toml|pubspec\.yaml|[^/]+\.csproj)$/.test(full)) configs.push(full);
      else if (langOf(full)) listed.push({ path: full, repo: repo.path });
    }
  }
  // A folder of repositories also has loose files, but need not appear as a repository when none are charted.
  const roots = repos.filter((repo) => !repo.isPlain || repos.length === 1 || listed.some((file) => file.repo === repo.path));
  return { repos: roots, listed, configs };
}

export const countFiles = async (folder) => (await listedIn(await realpath(folder))).listed.length;

export async function scan(folder, { onFile = () => {} } = {}) {
  const root = await realpath(folder);
  const readAt = new Date();
  const { repos, listed, configs } = await listedIn(root);
  // Before the code is read: a change made meanwhile then counts as one since.
  const [facts, uncommitted] = await Promise.all([repoFacts(repos), uncommittedIn(repos)]);
  listed.sort((a, b) => a.path.localeCompare(b.path));
  let read = 0;
  const files = (await inBatches(listed, async (file) => {
    const text = await readText(root, file.path);
    onFile(++read, listed.length);
    if (text === null) return null;
    return { ...file, ...extract(file.path, withoutMark(text)), loc: text.split("\n").length, hash: Bun.hash(text).toString(16) };
  })).filter(Boolean);
  const resolve = resolverFor(files, await configsOf(root, configs));
  return { root, name: basename(root), repos: facts, readAt, uncommitted, ...connect(files, resolve) };
}

async function configsOf(root, paths) {
  const aliases = [];
  const goModules = [];
  const psr4 = [];
  const crates = [];
  const dartPackages = [];
  const csprojs = [];
  const packages = [];
  for (const path of paths) {
    if (/(^|\/)package\.json$/.test(path)) {
      packages.push(dirOf(path));
      continue;
    }
    const read = await readText(root, path);
    if (read === null) continue;
    const text = withoutMark(read);
    const dir = dirOf(path);
    if (path.endsWith("go.mod")) goModules.push(...goModulesOf(text, dir));
    else if (path.endsWith("composer.json")) psr4.push(...psr4Of(text, dir));
    else if (path.endsWith("Cargo.toml")) {
      const crate = cargoCrateOf(text, dir);
      if (crate) crates.push(crate);
    } else if (path.endsWith(".csproj")) csprojs.push(csprojOf(text, dir));
    else if (path.endsWith("pubspec.yaml")) {
      const one = dartPackageOf(text, dir);
      if (one) dartPackages.push(one);
    } else aliases.push(...aliasesOf(text, dir));
  }
  return { aliases, goModules, psr4, crates, dartPackages, csprojs, packages };
}

async function repoFacts(repos) {
  return Promise.all(repos.map(async (repo) => {
    if (repo.isPlain) return { path: repo.path, name: basename(repo.dir), branch: null, head: null };
    const [branch, head] = await Promise.all([git(repo.dir, ["rev-parse", "--abbrev-ref", "HEAD"]), git(repo.dir, ["rev-parse", "HEAD"])]);
    return { path: repo.path, name: basename(repo.dir), branch: branch.ok ? branch.out : null, head: head.ok ? head.out : null, ...(!head.ok && { isUnborn: true }) };
  }));
}
