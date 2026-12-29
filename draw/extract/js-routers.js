import { closingOf } from "./address.js";
import { all } from "./text.js";

export const TYPED = String.raw`(?:\s*<(?:[^<>()]|<(?:[^<>()]|<[^<>()]*>)*>)*>)?`;
const MAKER = String.raw`(?:new\s+)?(?:[\w$]+\.|require\(\s*['"][^'"\n]+['"]\s*\)\.)?(?:Router|KoaRouter|express|[Ff]astify|Hono)${TYPED}\(`;
const MADE = new RegExp(String.raw`\b(?:const|let|var)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:await\s+)?${MAKER}`, "g");
const JUST_MADE = new RegExp(String.raw`(?<![\w$.])${MAKER}`, "g");
const KNOWN = String.raw`\b(?:app|router|server|fastify|hono|routes|r)`;
const STARTS = String.raw`(?=\s*\.\s*(?:get|post|put|patch|delete|all|route|use)\b)`;
const CALL = new RegExp(String.raw`\s*\.\s*([\w$]+)${TYPED}\(`, "y");
const PATH = /\s*(['"`])(\/[^'"`]*)\1\s*(\)?)/y;
const VERB = /^(?:get|post|put|patch|delete|all)$/i;

export const routersMade = (text) => new Set(all(MADE, text).map((m) => m[1]));

// Each call in app.get("/", all).post("/", make), also when it starts at the router's making.
function* callsFrom(text, start) {
  for (let at = start; ; ) {
    CALL.lastIndex = at;
    const call = CALL.exec(text);
    if (!call) return;
    const from = CALL.lastIndex;
    PATH.lastIndex = from;
    const [, , path = null, isAlone = ""] = PATH.exec(text) ?? [];
    yield { verb: call[1], path, isAlone: Boolean(isAlone), index: from - 1 };
    const closes = closingOf(text, from);
    if (closes < 0) return;
    at = closes + 1;
  }
}

export function routesOn(text, made) {
  const routers = made.size ? String.raw`(?:${KNOWN}|(?<![\w$])(?:${[...made].map((name) => name.replaceAll("$", "\\$")).join("|")}))` : KNOWN;
  const starts = all(new RegExp(`${routers}${STARTS}`, "gi"), text).map((m) => m.index + m[0].length);
  for (const m of all(JUST_MADE, text)) {
    const closes = closingOf(text, m.index + m[0].length);
    if (closes >= 0) starts.push(closes + 1);
  }
  const routes = [];
  for (const start of starts) {
    let shared = null;
    for (const { verb, path, isAlone, index } of callsFrom(text, start)) {
      if (verb === "route") shared = isAlone ? path : null;
      else if (VERB.test(verb) && (path ?? shared) !== null) routes.push({ m: /^all$/i.test(verb) ? "ANY" : verb.toUpperCase(), p: path ?? shared, index });
    }
  }
  return routes.sort((a, b) => a.index - b.index);
}
