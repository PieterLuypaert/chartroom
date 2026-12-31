import { argumentsAfter, closingOf } from "./address.js";
import { endOfHole } from "./js-comments.js";
import { all, joinUrl, madeIn } from "./text.js";

export const TYPED = String.raw`(?:\s*<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?`;
const NAMED_MAKER = String.raw`(?:new\s+)?(?:[\w$]+\.|require\(\s*['"][^'"\n]+['"]\s*\)\.)?(?:Router|KoaRouter|express|[Ff]astify|Hono)`;
const PACKAGE_MAKER = String.raw`require\(\s*['"](?:express|fastify|[^'"\n./][^'"\n]*router)['"]\s*\)`;
const MAKER = String.raw`(?:${NAMED_MAKER}|${PACKAGE_MAKER})${TYPED}\(`;
const MADE = new RegExp(String.raw`\b(?:const|let|var)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:await\s+)?${MAKER}`, "g");
const JUST_MADE = new RegExp(String.raw`(?<![\w$.])${MAKER}`, "g");
const KNOWN = String.raw`\b(?:app|router|server|fastify|hono|routes|r)`;
const IS_KNOWN = new RegExp(`^${KNOWN}$`, "i");
const STARTS = String.raw`(?=\s*\.\s*(?:get|post|put|patch|delete|all|route|use|basePath|register)\b)`;
const CALL = new RegExp(String.raw`\s*\.\s*([\w$]+)${TYPED}\(`, "y");
const PATH = /\s*(['"`])(\/[^'"`]*)\1\s*(\)?)/y;
const VERB = /^(?:get|post|put|patch|delete|all)$/i;

const PREFIX = /(?:^|[{,])\s*prefix\s*:\s*(['"`])(\/[^'"`]*)\1/;
const PLUGIN = /([\w$]+)\s*\.\s*register\(\s*(?:async\s+)?(?:function\b\s*[\w$]*\s*\(\s*([\w$]+)[^)]*\)|\(\s*([\w$]+)[^)]*\)[^={]*=>|([\w$]+)\s*=>)\s*\{/g;
const PREFIXED = /(?<![\w$.])([\w$]+)\.prefix\(\s*(['"`])(\/[^'"`]*)\2\s*\)/g;

// Koa takes the path of a router in its options or in prefix(), Hono in basePath().
export function routersMade(text) {
  const own = all(MADE, text).map((m) => {
    const at = m.index + m[0].length;
    const bases = [...callsFrom(text, closingOf(text, at) + 1 || text.length)].filter((call) => call.verb === "basePath" && call.path).map((call) => call.path);
    return { name: m[1], at, prefix: bases.length ? joinUrl(...bases) : PREFIX.exec(argumentsAfter(text, at)?.outer ?? "")?.[2] ?? "" };
  });
  const found = madeIn([...own, ...pluginsIn(text, own)].sort((a, b) => a.at - b.at));
  for (const m of all(PREFIXED, text)) {
    const router = found.made.find((one) => one.id === found.idAt(m[1], m.index));
    if (router) router.prefix = m[3];
  }
  return found;
}

// Fastify gives a router to the function that is registered: app.register(async (api) => { api.get("/orders", all) }, { prefix: "/api" }).
function pluginsIn(text, made) {
  const names = new Set(made.map((one) => one.name));
  return all(PLUGIN, text).flatMap((m) => {
    const name = m[2] ?? m[3] ?? m[4];
    const at = m.index + m[0].length;
    const until = endOfHole(text, at);
    const prefix = PREFIX.exec(argumentsAfter(text, until)?.outer ?? "")?.[2];
    if (!prefix && !names.has(m[1]) && !IS_KNOWN.test(m[1])) return [];
    names.add(name);
    return [{ name, at, until, prefix: "", mountedAt: prefix ?? "", registeredAt: m.index + m[0].indexOf("(") + 1 }];
  });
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

// The routes of a file, and for each call on a router the name of that router and the path before it in its chain, by where its arguments start.
export function routesOn(text, { made, idAt }) {
  const names = [...new Set(made.map((one) => one.name))].map((name) => name.replaceAll("$", "\\$"));
  const routers = names.length ? String.raw`(?:${KNOWN}|(?<![\w$])(?:${names.join("|")}))` : KNOWN;
  const starts = all(new RegExp(`(${routers})${STARTS}`, "gi"), text).map((m) => ({ name: m[1], on: idAt(m[1], m.index), at: m.index + m[0].length }))
    .filter(({ name, on }) => on || IS_KNOWN.test(name) || !made.some((one) => one.name === name));
  const madeAt = new Map(made.map((one) => [one.at, one.id]));
  for (const m of all(JUST_MADE, text)) {
    const from = m.index + m[0].length;
    const closes = closingOf(text, from);
    if (closes >= 0) starts.push({ on: madeAt.get(from), at: closes + 1, isMaking: madeAt.has(from) });
  }
  const routes = [];
  const calls = new Map();
  for (const { on, at, isMaking = false } of starts) {
    let shared = null;
    let base = "";
    for (const { verb, path, isAlone, from } of callsFrom(text, at)) {
      if (on || base) calls.set(from, { on, base });
      if (verb === "basePath" && path && !isMaking) base = joinUrl(base, path);
      if (verb === "route") shared = isAlone ? path : null;
      else if (VERB.test(verb) && (path ?? shared) !== null) routes.push({ m: /^all$/i.test(verb) ? "ANY" : verb.toUpperCase(), p: base ? joinUrl(base, path ?? shared) : path ?? shared, index: from - 1, ...(on && { on }) });
    }
  }
  return { routes: routes.sort((a, b) => a.index - b.index), calls };
}

const NAMED = String.raw`(?:\b(?:const|let|var)\s+|\bexports\.)([\w$]+)\s*(?::[^=\n]+)?=\s*|\b(module\.exports\s*=|export\s+default)\s*`;
const FUNCTION = new RegExp(String.raw`(?:${NAMED})?(?:async\s+)?\bfunction\b\s*([\w$]*)\s*(?:<[^<>(]*>)?\(`, "g");
const ARROW = new RegExp(String.raw`(?:${NAMED})(?:async\s+)?(?:\(|[\w$]+\s*(?==>))`, "g");
const BODY = /\s*(?::[^={]*)?(=>)?\s*(\{)?/y;
const GIVEN = new RegExp(String.raw`\breturn\s+(?:([\w$]+)\s*[;\n}]|${MAKER})`, "g");
const MADE_HERE = new RegExp(String.raw`\(?\s*${MAKER}`, "y");

// The functions that give a router they make, by name, with the name of that router, or null when it has none.
export function routersGiven(text, { made, idAt }) {
  const given = new Map();
  if (!made.length && text.search(JUST_MADE) < 0) return given;
  for (const m of [...all(FUNCTION, text), ...all(ARROW, text)]) {
    const router = routerFrom(text, m.index + m[0].length, idAt);
    if (router !== undefined) for (const name of [m[1], m[2] && "default", m[3]]) if (name) given.set(name, router);
  }
  return given;
}

function routerFrom(text, from, idAt) {
  BODY.lastIndex = text[from - 1] === "(" ? closingOf(text, from) + 1 : from;
  const [, isArrow, opens] = BODY.exec(text) ?? [];
  const start = BODY.lastIndex;
  if (!opens) {
    MADE_HERE.lastIndex = start;
    return isArrow && MADE_HERE.test(text) ? null : undefined;
  }
  const returned = all(GIVEN, text.slice(start, endOfHole(text, start))).map((m) => (m[1] ? idAt(m[1], start + m.index) : null));
  return returned.findLast((one) => one !== undefined);
}

const MOUNTED = /\.(?:use|route)\(\s*(['"`])(\/[^'"`]*)\1\s*,|\.use\((?!\s*['"`])/g;
const REGISTERED = /\.register\(\s*(?:([\w$.]+)|(?:require|import)\(\s*(['"])([^'"]+)\2\s*\)(?:\.([\w$]+))?)\s*,\s*\{[^}]*prefix\s*:\s*(['"`])(\/[^'"`]*)\5/g;
const REQUIRED = /\brequire\(\s*(['"])([^'"]+)\1\s*\)(?:\.([\w$]+))?(?:\.[\w$]+)*/g;

// Any handler can be a router. Only the last one after a path is taken for one without being known as such (mustBeRouter).
export function jsMounts(text, calls, { made, idAt }) {
  const mounts = [];
  const add = (m, prefix, { isRouter, ...router }, mustBeRouter = false) => {
    const { on, base } = calls.get(m.index + m[0].indexOf("(") + 1) ?? {};
    const own = router.name && !router.member ? idAt(router.name, m.index) : undefined;
    const isGuess = isRouter ? false : mustBeRouter || Boolean(router.isCalled && router.name);
    mounts.push({ prefix: base ? joinUrl(base, prefix) : prefix, ...router, ...(own && { name: own }), ...(on && { on }), ...(isGuess && { mustBeRouter: true }) });
  };
  for (const m of all(MOUNTED, text)) {
    const from = m.index + m[0].length;
    const closes = closingOf(text, from);
    if (closes < 0) continue;
    const handlers = handlersIn(text.slice(from, closes));
    handlers.forEach((one, at) => add(m, m[2] ?? "", one, !m[2] || at < handlers.length - 1));
  }
  for (const m of all(REGISTERED, text)) add(m, m[6], m[1] ? named(m[1]) : { spec: m[3], ...(m[4] && { member: m[4] }) });
  for (const { id, mountedAt, registeredAt } of made) {
    const on = calls.get(registeredAt)?.on;
    if (registeredAt) mounts.push({ prefix: mountedAt, name: id, ...(on && { on }), isInPlace: true });
  }
  return mounts;
}

const HANDLER = /^(?:@(\d+)@|([\w$.]+?))(\.(?:routes|middleware)(?=#))?(#*)$/;
const IS_KOA = /^(?:routes|middleware)$/;

// Koa mounts what orders.routes() gives. Another call counts when the function it calls is known to give a router (isCalled).
function handlersIn(args) {
  const required = [];
  const marked = args.replace(REQUIRED, (_all, _quote, spec, member) => `@${required.push({ spec, ...(member && { member }) }) - 1}@`);
  return withoutBrackets(marked).split(",").map((one) => one.trim()).flatMap((one) => {
    const [, at, name, ofKoa, call] = HANDLER.exec(one) ?? [];
    if (name) return [{ ...named(name), ...(ofKoa ? { isRouter: true } : call && { isCalled: true }) }];
    if (!at) return [];
    const { spec, member } = required[at];
    return [call && IS_KOA.test(member) ? { spec, isRouter: true } : { ...required[at], ...(call && { isCalled: true }) }];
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
