import { endpointFor } from "./resolve/endpoints.js";
import { dirOf, joinPath } from "./resolve/paths.js";

const joinUrl = (...parts) => `/${parts.join("/").split("/").filter(Boolean).join("/")}`;

function prefixesOf(files, resolve) {
  const mounted = [];
  for (const file of files) {
    for (const mount of file.mounts ?? []) {
      const imported = mount.spec ? { spec: mount.spec, names: [] } : file.imports.find((one) => one.names.includes(mount.name));
      if (!imported) continue;
      for (const to of resolve(file, imported.spec, mount.spec ? [] : [mount.name]).files) if (to !== file.path) mounted.push({ from: file.path, to, prefix: mount.prefix });
    }
  }
  const prefixOf = new Map();
  for (let depth = 0; depth < 5; depth += 1) for (const one of mounted) prefixOf.set(one.to, joinUrl(prefixOf.get(one.from) ?? "", one.prefix));
  return prefixOf;
}

function routesAnswered(file, byPath) {
  if (file.lang !== "ruby" || !/(^|\/)config\/routes(\.rb$|\/)/.test(file.path)) return { routes: file.routes.map((route) => ({ ...route, file: file.path, from: file.path })), drawn: [] };
  const app = dirOf(dirOf(file.path));
  const out = { routes: [], drawn: [] };
  if (file.path === joinPath(app, "config/routes.rb") && byPath.has(joinPath(app, "config/application.rb"))) drawRoutes(file, { app, byPath, path: "", module: "", res: null, seen: [file.path] }, out);
  return out;
}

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

function resourceAround(res, around) {
  if (!res) return null;
  if (res.isAround) return around.res ?? null;
  return { controller: joinPath(around.module, res.controller), member: joinUrl(around.path, res.member), collection: joinUrl(around.path, res.collection) };
}

function routeAnsweredIn(file, { controller, action, ...route }, { app, byPath }) {
  const answerer = controller && byPath.get(joinPath(app, `app/controllers/${controller}_controller.rb`));
  if (!answerer) return { ...route, file: file.path, from: file.path };
  const line = answerer.actions?.find((one) => one.name === action)?.line ?? 1;
  const className = `${controller.split("/").map((part) => part.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("")).join("::")}Controller`;
  return { ...route, line, file: answerer.path, from: file.path, className };
}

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
