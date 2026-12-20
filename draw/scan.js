// Reads a project: its repos (the folder's own, or the repos side by side in it), every code file
// git knows in them, and what each file imports, defines, answers and asks for. Mechanical work,
// with no Claude in it.
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { extract, langOf } from "./extract.js";
import { aliasesOf, cargoCrateOf, csprojOf, dartPackageOf, dirOf, endpointFor, goModuleOf, joinPath, psr4Of, resolverFor } from "./resolve.js";

// Folders whose files are installed, built or charted, never written: left out even where git
// keeps them. In a folder git does not know, the usual build and cache folders are left out too.
const SKIPPED = new Set(["node_modules", "vendor", "dist", ".next", ".nuxt", ".svelte-kit", "__pycache__", ".chartroom", ".git"]);
const SKIPPED_WITHOUT_GIT = new Set(["build", "out", "target", "coverage", ".turbo", ".cache", ".venv", "venv"]);
const READ_AT_ONCE = 64;

async function git(dir, args) {
  const run = Bun.spawn(["git", "-C", dir, ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  return { ok: code === 0, out: out.trim(), err: err.trim() };
}

const isSkipped = (path, isPlain) => path.split("/").some((part) => SKIPPED.has(part) || (isPlain && SKIPPED_WITHOUT_GIT.has(part))) || /\.(min\.js|map)$/.test(path) || /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(path);

// The repos to read: the one the folder is in (only the part under the folder), else each repo in
// a folder up to two levels down. A folder with neither is read as plain files.
async function reposOf(root) {
  const top = await git(root, ["rev-parse", "--show-toplevel"]);
  if (top.ok) return [{ path: "", dir: root }];
  const repos = [];
  for (const one of await readdir(root, { withFileTypes: true })) {
    if (!one.isDirectory() || SKIPPED.has(one.name)) continue;
    const dir = join(root, one.name);
    if (await isRepo(dir)) repos.push({ path: one.name, dir });
    else for (const two of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (two.isDirectory() && !SKIPPED.has(two.name) && (await isRepo(join(dir, two.name)))) repos.push({ path: `${one.name}/${two.name}`, dir: join(dir, two.name) });
    }
  }
  return repos.length ? repos : [{ path: "", dir: root, isPlain: true }];
}

const isRepo = (dir) => stat(join(dir, ".git")).then(() => true, () => false);

// Every path in a repo that git tracks or would track, relative to the repo's folder.
async function pathsIn(repo) {
  if (repo.isPlain) return walk(repo.dir, "");
  const listed = await git(repo.dir, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  if (!listed.ok) throw new Error(`git could not list the files in ${repo.dir}: ${listed.err}`);
  return [...new Set(listed.out.split("\0").filter(Boolean))];
}

async function walk(dir, prefix) {
  const out = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    if (SKIPPED.has(entry.name) || SKIPPED_WITHOUT_GIT.has(entry.name) || entry.name.startsWith(".")) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await walk(dir, path)));
    else out.push(path);
  }
  return out;
}

// A file's text, however big; null for what is not a file, or not text.
async function readText(path) {
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) return null;
  const text = await readFile(path, "utf8");
  return text.includes("\0") ? null : text;
}

async function inBatches(items, work) {
  const out = [];
  for (let start = 0; start < items.length; start += READ_AT_ONCE) out.push(...(await Promise.all(items.slice(start, start + READ_AT_ONCE).map(work))));
  return out;
}

// The project read: its repos, its code files with what each says, the endpoints, and the links
// between files (imports, and requests matched to the endpoint that answers them), plus the
// packages and outside hosts each file uses. `onFile` hears how far reading has got.
export async function scan(folder, { onFile = () => {} } = {}) {
  const root = await realpath(folder);
  const repos = await reposOf(root);
  const listed = [];
  const configs = [];
  for (const repo of repos) {
    for (const path of await pathsIn(repo)) {
      const full = repo.path ? `${repo.path}/${path}` : path;
      if (isSkipped(full, repo.isPlain)) continue;
      if (/(^|\/)((tsconfig[\w.-]*|jsconfig|composer)\.json|go\.mod|Cargo\.toml|pubspec\.yaml|[^/]+\.csproj)$/.test(full)) configs.push(full);
      else if (langOf(full)) listed.push({ path: full, repo: repo.path });
    }
  }
  listed.sort((a, b) => a.path.localeCompare(b.path));
  let read = 0;
  const files = (await inBatches(listed, async (file) => {
    // A file that cannot be read (gone since git listed it, or not ours to read) is left out alone.
    const text = await readText(join(root, file.path)).catch((error) => {
      console.log(`chartroom: ${file.path} was left out: ${error.message}`);
      return null;
    });
    onFile(++read, listed.length);
    if (text === null) return null;
    return { ...file, ...extract(file.path, text), loc: text.split("\n").length, hash: Bun.hash(text).toString(16) };
  })).filter(Boolean);
  const resolve = resolverFor(files, await configsOf(root, configs));
  return { root, name: basename(root), repos: await repoFacts(repos), ...connect(files, resolve) };
}

async function configsOf(root, paths) {
  const aliases = [];
  const goModules = [];
  const psr4 = [];
  const crates = [];
  const dartPackages = [];
  const csprojs = [];
  for (const path of paths) {
    const text = await readText(join(root, path));
    if (text === null) continue;
    const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    if (path.endsWith("go.mod")) {
      const module = goModuleOf(text, dir);
      if (module) goModules.push(module);
    } else if (path.endsWith("composer.json")) psr4.push(...psr4Of(text, dir));
    else if (path.endsWith("Cargo.toml")) {
      const crate = cargoCrateOf(text, dir);
      if (crate) crates.push(crate);
    } else if (path.endsWith(".csproj")) csprojs.push(csprojOf(text, dir));
    else if (path.endsWith("pubspec.yaml")) {
      const one = dartPackageOf(text, dir);
      if (one) dartPackages.push(one);
    } else aliases.push(...aliasesOf(text, dir));
  }
  return { aliases, goModules, psr4, crates, dartPackages, csprojs };
}

async function repoFacts(repos) {
  return Promise.all(repos.map(async (repo) => {
    if (repo.isPlain) return { path: repo.path, name: basename(repo.dir), branch: null, head: null };
    const [branch, head] = await Promise.all([git(repo.dir, ["rev-parse", "--abbrev-ref", "HEAD"]), git(repo.dir, ["rev-parse", "HEAD"])]);
    return { path: repo.path, name: basename(repo.dir), branch: branch.ok ? branch.out : null, head: head.ok ? head.out : null };
  }));
}

const joinUrl = (...parts) => `/${parts.join("/").split("/").filter(Boolean).join("/")}`;

// Where each file's routes are mounted: the path a router is mounted at in the file that imports
// it, after the path that file is mounted at itself, followed a few files deep.
function prefixesOf(files, resolve) {
  const mounted = [];
  for (const file of files) {
    for (const mount of file.mounts ?? []) {
      const imported = file.imports.find((one) => one.names.includes(mount.name));
      if (!imported) continue;
      for (const to of resolve(file, imported.spec, imported.names).files) if (to !== file.path) mounted.push({ from: file.path, to, prefix: mount.prefix });
    }
  }
  const prefixOf = new Map();
  for (let depth = 0; depth < 5; depth += 1) for (const one of mounted) prefixOf.set(one.to, joinUrl(prefixOf.get(one.from) ?? "", one.prefix));
  return prefixOf;
}

// Where a file's own routes are answered, each with the file that declares it (`from`): in the file
// itself, except in a Rails app's config/routes.rb (beside a config/application.rb), whose routes
// and those of the files it draws (see drawRoutes) each go to the controller that answers them.
// `drawn` holds each file drawn, by the file that draws it. A config/routes.rb outside a Rails app,
// and a file under config/routes/, has no routes of its own: a drawn file's come with the draw.
function routesAnswered(file, byPath) {
  if (file.lang !== "ruby" || !/(^|\/)config\/routes(\.rb$|\/)/.test(file.path)) return { routes: file.routes.map((route) => ({ ...route, file: file.path, from: file.path })), drawn: [] };
  const app = dirOf(dirOf(file.path));
  const out = { routes: [], drawn: [] };
  if (file.path === joinPath(app, "config/routes.rb") && byPath.has(joinPath(app, "config/application.rb"))) drawRoutes(file, { app, byPath, path: "", module: "", res: null, seen: [file.path] }, out);
  return out;
}

// A routes file's routes under the path, controller folder and resource around it, then those of
// each file it draws, config/routes/<name>.rb of the app as Rails reads it, under the path, folder
// and resource around the draw. A route that needs a resource where there is none is left out, and a
// draw of a missing file, or of one already being drawn, adds nothing.
function drawRoutes(file, around, out) {
  for (const { under, ofResource, ...route } of file.routes) {
    const base = under ? around.res?.[under] : around.path;
    const controller = ofResource ? around.res?.controller : route.controller && joinPath(around.module, route.controller);
    if (base === undefined || (ofResource && !controller)) continue;
    out.routes.push(routeAnsweredIn(file, { ...route, p: joinUrl(base, route.p), controller }, around));
  }
  for (const draw of file.draws ?? []) {
    const drawn = around.byPath.get(joinPath(around.app, `config/routes/${draw.name}.rb`));
    if (!drawn || around.seen.includes(drawn.path)) continue;
    out.drawn.push({ from: file.path, to: drawn.path, name: draw.name });
    drawRoutes(drawn, { ...around, path: joinUrl(around.path, draw.path), module: joinPath(around.module, draw.module), res: resourceAround(draw.res, around), seen: [...around.seen, drawn.path] }, out);
  }
}

// The resource a draw stands in, its paths and controller under those around the drawing file; the
// one around that file when the draw is at its top.
function resourceAround(res, around) {
  if (!res) return null;
  if (res.isAround) return around.res ?? null;
  return { controller: joinPath(around.module, res.controller), member: joinUrl(around.path, res.member), collection: joinUrl(around.path, res.collection) };
}

// A Rails route on the controller that answers it, at its action's `def` (its first line when it
// has none, as for an action a parent or concern defines), with the class it names; or on the file
// that declares it when the controller has no file, as a mount is.
function routeAnsweredIn(file, { controller, action, ...route }, { app, byPath }) {
  const answerer = controller && byPath.get(joinPath(app, `app/controllers/${controller}_controller.rb`));
  if (!answerer) return { ...route, file: file.path, from: file.path };
  const line = answerer.actions?.find((one) => one.name === action)?.line ?? 1;
  const className = `${controller.split("/").map((part) => part.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("")).join("::")}Controller`;
  return { ...route, line, file: answerer.path, from: file.path, className };
}

// The files with their imports resolved, the endpoints, and the links: one per pair of files and
// kind, with how many imports or requests it stands for.
export function connect(files, resolve) {
  const links = new Map();
  const link = (a, b, kind, label) => {
    if (a === b) return;
    const key = `${a}>${b}>${kind}`;
    const one = links.get(key) ?? { a, b, k: kind, w: 0, labels: [] };
    one.w += 1;
    if (label && !one.labels.includes(label)) one.labels.push(label);
    links.set(key, one);
  };
  const prefixOf = prefixesOf(files, resolve);
  const byPath = new Map(files.map((file) => [file.path, file]));
  const routes = [];
  for (const file of files) {
    const answered = routesAnswered(file, byPath);
    for (const one of answered.drawn) link(one.from, one.to, "import", one.name);
    const linked = new Set();
    for (const { className, from, ...route } of answered.routes) {
      routes.push({ ...route, p: joinUrl(prefixOf.get(file.path) ?? "", file.prefix ?? "", route.p) });
      if (!className || linked.has(`${from}>${route.file}`)) continue;
      link(from, route.file, "import", className);
      linked.add(`${from}>${route.file}`);
    }
  }
  const out = files.map((file) => {
    const packages = new Set();
    for (const { spec, names } of file.imports) {
      const found = resolve(file, spec, names);
      for (const to of found.files) link(file.path, to, "import", names.slice(0, 4).join(", "));
      if (found.pkg) packages.add(found.pkg);
    }
    for (const name of file.refs ?? []) for (const to of resolve.inScope?.(file, name) ?? []) link(file.path, to, "import", name);
    const hosts = new Set();
    for (const request of file.requests) {
      if (request.host && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(request.host)) hosts.add(request.host);
      if (request.host && request.path === "/") continue;
      const route = request.host && !/^(localhost|127\.0\.0\.1)$/.test(request.host) ? null : endpointFor({ ...request, file: file.path }, routes);
      if (route) link(file.path, route.file, "http", `${route.m === "ANY" ? request.m : route.m} ${route.p}`);
    }
    const { imports, requests, mounts, prefix, refs, actions, draws, usings, declares, opens, aliases, prefixes, types, ...kept } = file;
    return { ...kept, packages: [...packages], hosts: [...hosts], requestCount: requests.length };
  });
  return { files: out, routes, links: [...links.values()] };
}
