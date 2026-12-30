import { argumentsAfter, closingOf } from "./address.js";
import { all, joinUrl, madeIn } from "./text.js";

export const TYPED = String.raw`(?:\s*<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?`;
const NAMED_MAKER = String.raw`(?:new\s+)?(?:[\w$]+\.|require\(\s*['"][^'"\n]+['"]\s*\)\.)?(?:Router|KoaRouter|express|[Ff]astify|Hono)`;
const PACKAGE_MAKER = String.raw`require\(\s*['"](?:express|fastify|[^'"\n./][^'"\n]*router)['"]\s*\)`;
const MAKER = String.raw`(?:${NAMED_MAKER}|${PACKAGE_MAKER})${TYPED}\(`;
const MADE = new RegExp(String.raw`\b(?:const|let|var)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:await\s+)?${MAKER}`, "g");
const JUST_MADE = new RegExp(String.raw`(?<![\w$.])${MAKER}`, "g");
const KNOWN = String.raw`\b(?:app|router|server|fastify|hono|routes|r)`;
const STARTS = String.raw`(?=\s*\.\s*(?:get|post|put|patch|delete|all|route|use|basePath)\b)`;
const CALL = new RegExp(String.raw`\s*\.\s*([\w$]+)${TYPED}\(`, "y");
const PATH = /\s*(['"`])(\/[^'"`]*)\1\s*(\)?)/y;
const VERB = /^(?:get|post|put|patch|delete|all)$/i;

const PREFIX = /(?:^|[{,])\s*prefix\s*:\s*(['"`])(\/[^'"`]*)\1/;
const PREFIXED = /(?<![\w$.])([\w$]+)\.prefix\(\s*(['"`])(\/[^'"`]*)\2\s*\)/g;

// Koa takes the path of a router in its options or in prefix(), Hono in basePath().
export function routersMade(text) {
  const found = madeIn(all(MADE, text).map((m) => {
    const at = m.index + m[0].length;
    const bases = [...callsFrom(text, closingOf(text, at) + 1 || text.length)].filter((call) => call.verb === "basePath" && call.path).map((call) => call.path);
    return { name: m[1], at, prefix: bases.length ? joinUrl(...bases) : PREFIX.exec(argumentsAfter(text, at)?.outer ?? "")?.[2] ?? "" };
  }));
  for (const m of all(PREFIXED, text)) {
    const router = found.made.find((one) => one.id === found.idAt(m[1], m.index));
    if (router) router.prefix = m[3];
  }
  return found;
}

// Each call in app.get("/", all).post("/", make), also when it starts at the router's making.
function* callsFrom(text, start) {
  for (let at = start; ; ) {
    CALL.lastIndex = at;
    const call = CALL.exec(text);
    if (!call) return;
    const from = CALL.lastIndex;
    PATH.lastIndex = from;
    const [, , path = null, isAlone = ""] = PATH.exec(text) ?? [];
    yield { verb: call[1], path, isAlone: Boolean(isAlone), from };
    const closes = closingOf(text, from);
    if (closes < 0) return;
    at = closes + 1;
  }
}

// The routes of a file, and for each call on a router the name of that router, by where its arguments start.
export function routesOn(text, { made, idAt }) {
  const names = [...new Set(made.map((one) => one.name))].map((name) => name.replaceAll("$", "\\$"));
  const routers = names.length ? String.raw`(?:${KNOWN}|(?<![\w$])(?:${names.join("|")}))` : KNOWN;
  const starts = all(new RegExp(`(${routers})${STARTS}`, "gi"), text).map((m) => ({ on: idAt(m[1], m.index), at: m.index + m[0].length }));
  const madeAt = new Map(made.map((one) => [one.at, one.id]));
  for (const m of all(JUST_MADE, text)) {
    const from = m.index + m[0].length;
    const closes = closingOf(text, from);
    if (closes >= 0) starts.push({ on: madeAt.get(from), at: closes + 1, isMaking: madeAt.has(from) });
  }
  const routes = [];
  const owners = new Map();
  for (const { on, at, isMaking = false } of starts) {
    let shared = null;
    let base = "";
    for (const { verb, path, isAlone, from } of callsFrom(text, at)) {
      if (on) owners.set(from, on);
      if (verb === "basePath" && path && !isMaking) base = joinUrl(base, path);
      if (verb === "route") shared = isAlone ? path : null;
      else if (VERB.test(verb) && (path ?? shared) !== null) routes.push({ m: /^all$/i.test(verb) ? "ANY" : verb.toUpperCase(), p: base ? joinUrl(base, path ?? shared) : path ?? shared, index: from - 1, ...(on && { on }) });
    }
  }
  return { routes: routes.sort((a, b) => a.index - b.index), owners };
}

const MOUNTED = /\.(?:use|route)\(\s*(['"`])(\/[^'"`]*)\1\s*,|\.use\((?!\s*['"`])/g;
const REGISTERED = /\.register\(\s*(?:([\w$.]+)|(?:require|import)\(\s*(['"])([^'"]+)\2\s*\)(?:\.([\w$]+))?)\s*,\s*\{[^}]*prefix\s*:\s*(['"`])(\/[^'"`]*)\5/g;
const REQUIRED = /\brequire\(\s*(['"])([^'"]+)\1\s*\)(?:\.([\w$]+))?(?:\.[\w$]+)*/g;

// Any handler can be a router. Only the last one after a path is taken for one without being known as such (mustBeRouter).
export function jsMounts(text, owners, idAt) {
  const mounts = [];
  const add = (m, prefix, router, mustBeRouter = false) => {
    const on = owners.get(m.index + m[0].indexOf("(") + 1);
    const own = router.name && !router.member ? idAt(router.name, m.index) : undefined;
    mounts.push({ prefix, ...router, ...(own && { name: own }), ...(on && { on }), ...(mustBeRouter && { mustBeRouter }) });
  };
  for (const m of all(MOUNTED, text)) {
    const from = m.index + m[0].length;
    const closes = closingOf(text, from);
    if (closes < 0) continue;
    const handlers = handlersIn(text.slice(from, closes));
    handlers.forEach((one, at) => add(m, m[2] ?? "", one, !m[2] || at < handlers.length - 1));
  }
  for (const m of all(REGISTERED, text)) add(m, m[6], m[1] ? named(m[1]) : { spec: m[3], ...(m[4] && { member: m[4] }) });
  return mounts;
}

function handlersIn(args) {
  const required = [];
  const marked = args.replace(REQUIRED, (_all, _quote, spec, member) => `@${required.push({ spec, ...(member && { member }) }) - 1}@`);
  return withoutBrackets(marked).split(",").map((one) => one.trim()).flatMap((one) => {
    const at = /^@(\d+)@$/.exec(one)?.[1];
    return at ? [required[at]] : /^[\w$.]+$/.test(one) ? [named(one)] : [];
  });
}

function named(path) {
  const [name, member] = path.split(".");
  return { name, ...(member && { member }) };
}

function withoutBrackets(args) {
  const outer = args.replace(/\([^()]*\)|\{[^{}]*\}|\[[^[\]]*\]/g, "#");
  return outer === args ? args : withoutBrackets(outer);
}
