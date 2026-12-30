import { joinUrl } from "../extract/text.js";

const MAX_PASSED_ON = 6;
const TEST = /(^|[/_.-])(__tests__|tests?|specs?|e2e|conftest)([/_.-]|$)/i;

const isTest = (file) => Boolean(file.tests?.length) || TEST.test(file.path);
const routerIn = (file, name) => (file.routers?.size > 1 && file.routers.has(name) ? name : null);
const bindingOf = (file, name) => file.bindings?.get(name) ?? file.imports.find((one) => one.names.includes(name));

// The router a name leads to: { file, router, isMade }, where no router means any in that file, and isMade that it is one for certain.
function leadsTo({ byPath, resolve }, file, { spec, name = "*" }, member, depth) {
  const paths = resolve(file, spec, /^(\*|default)$/.test(name) ? [] : [name]).files;
  // Python: from app.routers import orders takes a module, from .orders import router a name in one.
  const isModule = file.lang === "python" && name !== "*" && resolve(file, spec, []).files.join() !== paths.join();
  const wanted = name === "*" || isModule ? member ?? "*" : name === "default" && member ? member : name;
  return paths.flatMap((path) => (byPath.has(path) ? routerCalled({ byPath, resolve }, byPath.get(path), wanted, depth + 1) : []));
}

function routerCalled(around, file, wanted, depth) {
  const whole = [{ file, router: null }];
  if (depth > MAX_PASSED_ON) return whole;
  const given = file.exported?.get(wanted) ?? (wanted === "*" ? file.exported?.get("default") : null);
  if (given?.spec) return leadsTo(around, file, given, null, depth);
  const local = given?.local ?? wanted;
  if (file.routers?.has(local)) return [{ file, router: routerIn(file, local), isMade: true }];
  const bound = file.bindings?.get(local);
  // What a call gives is this file's own when the file puts its endpoints on it.
  if (bound && !(bound.isCalled && file.routes.length)) return leadsTo(around, file, bound, null, depth);
  for (const spec of given ? [] : file.passes ?? []) {
    for (const path of around.resolve(file, spec, []).files) {
      const passed = around.byPath.get(path);
      if (passed && (passed.exported?.has(wanted) || passed.routers?.has(wanted) || passed.passes?.length)) return routerCalled(around, passed, wanted, depth + 1);
    }
  }
  return whole;
}

function mountsOf(files, around) {
  const mounts = [];
  for (const file of files) {
    for (const { prefix, name, member = null, spec, on = null, mustBeRouter = false, isInstead = false } of file.mounts ?? []) {
      const add = (to) => {
        if (mustBeRouter && !to.isMade) return;
        if (to.file !== file || (to.router && to.router !== on)) mounts.push({ from: { file, router: on }, to, prefix, isInstead, isTest: isTest(file) });
      };
      if (!spec && file.routers?.has(name)) add({ file, router: name, isMade: true });
      else {
        const bound = spec ? { spec } : bindingOf(file, name);
        if (bound) for (const to of leadsTo(around, file, { spec: bound.spec, name: bound.name ?? (bound.names ? name : "*") }, member, 0)) add(to);
      }
    }
  }
  return mounts;
}

// Every path a router of a file is mounted at. A test often mounts one by itself, which only counts when nothing else does.
export function prefixesOf(files, resolve) {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const mounts = Map.groupBy(mountsOf(files, { byPath, resolve }), (one) => one.to.file);
  const ownOf = (file, router) => file.routers?.get(router) || (file.routers?.size > 1 ? "" : file.prefix ?? "");
  const pathsOf = (file, router, seen) => {
    if (seen.includes(`${file.path} ${router}`)) return [];
    const all = (mounts.get(file) ?? []).filter(({ to }) => !to.router || to.router === router);
    const counted = all.some((one) => !one.isTest) ? all.filter((one) => !one.isTest) : all;
    const own = router || !seen.length ? ownOf(file, router) : "";
    const found = counted.flatMap(({ from, prefix, isInstead }) => pathsOf(from.file, from.router, [...seen, `${file.path} ${router}`]).map((path) => joinUrl(path, prefix, isInstead ? "" : own)));
    return found.length ? found : [joinUrl(own)];
  };
  const known = new Map();
  const prefixesFor = (file, router = null) => {
    if (router && !file.routers?.has(router) && file.bindings?.has(router)) {
      const [made] = leadsTo({ byPath, resolve }, file, file.bindings.get(router), null, 0).filter((one) => one.isMade);
      return made ? prefixesFor(made.file, made.router) : prefixesFor(file);
    }
    const key = `${file.path} ${router}`;
    if (!known.has(key)) known.set(key, [...new Set(pathsOf(file, router, []))]);
    return known.get(key);
  };
  return prefixesFor;
}
