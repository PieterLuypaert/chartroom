import { pluralOf, singularOf } from "./inflect.js";
import { all, METHODS } from "./text.js";

// Rails: `namespace` and `scope` prefix a path and a controller folder; routes in a `resources` block nest under /orders/:order_id; `draw(:admin)` loads config/routes/admin.rb in place.
const RESOURCE_ROUTES = [["GET", false, "", "index"], ["GET", false, "/new", "new"], ["POST", false, "", "create"], ["GET", true, "", "show"], ["GET", true, "/edit", "edit"], ["PATCH", true, "", "update"], ["PUT", true, "", "update"], ["DELETE", true, "", "destroy"]];
const ROUTE_VERBS = new Set(["get", "post", "put", "patch", "delete", "match"]);
const urlOfParts = (...parts) => `/${parts.join("/").replace(/\([^)]*\)/g, "").split("/").filter(Boolean).join("/")}`;

const POSITIONAL = /^\s*(?:(['"])([^'"]*)\1|:(\w+))\s*(?:,|(?=\))|$)/;
const AROUND = { controller: "", member: "", collection: "", isAround: true };

export function railsRoutesOf(text, isDrawn) {
  const concerns = new Map();
  const startOf = (res) => ({ here: { path: "", module: "", res, under: null }, routes: [], draws: [] });
  const file = startOf(isDrawn ? AROUND : null);
  const stack = [file];
  for (const { code, line } of statementsOf(text)) {
    const m = /^\s*(\w+)\s*\(?\s*(.*?)\)?\s*$/.exec(code);
    if (!m) continue;
    const [, word, rest] = m;
    const { here, routes, draws } = stack.at(-1);
    if (word === "end") {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const isBlock = /\bdo(\s*\|[^|]*\|)?$/.test(rest) || /^(if|unless|case|while|until|begin|def)$/.test(word);
    if (word === "concern" && isBlock) {
      const concern = startOf(AROUND);
      concerns.set(valueOf(rest.split(/[\s,]/)[0]), { routes: concern.routes, draws: concern.draws });
      stack.push(concern);
      continue;
    }
    const found = routeLine(here, word, rest.replace(/\s*\bdo(\s*\|[^|]*\|)?$/, ""), line);
    routes.push(...found.routes.map((route) => (here.under && !route.under ? { ...route, under: here.under } : route)));
    draws.push(...(found.draws ?? []));
    if (isBlock) stack.push({ here: found.inside ?? here, routes, draws });
  }
  return { routes: file.routes, draws: file.draws, concerns };
}

// A line that ends in a comma or an option's name, or in a list that is still open, goes on below.
const GOES_ON = /(?:,|=>|\w:|\\)$|\[[^\]/]*$/;

function statementsOf(text) {
  const statements = [];
  let open = null;
  text.split("\n").forEach((raw, at) => {
    const code = raw.trimEnd().replace(/(^|\s)#(?!\{).*$/, "").trimEnd();
    if (!code) return;
    const whole = open ? { code: `${open.code.replace(/\\$/, "")} ${code.trimStart()}`, line: open.line } : { code, line: at + 1 };
    open = GOES_ON.test(whole.code) ? whole : null;
    if (!open) statements.push(whole);
  });
  return open ? [...statements, open] : statements;
}

// A concern is a set of routes that is put in at each place that names it, as a file that is drawn is.
const concernsAt = (here, names, line) => names.map((concern) => ({ concern, line, path: here.path, module: here.module, res: here.res }));

function routeLine(here, word, rest, line) {
  if (word === "namespace") {
    const name = valueOf(rest.split(",")[0]);
    return { routes: [], inside: { path: urlOfParts(here.path, optionOf(rest, "path") ?? name), module: joinFolders(here.module, name), res: null } };
  }
  if (word === "scope") {
    const path = positionalsIn(rest).join("/") || (optionOf(rest, "path") ?? "");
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
    return { routes: [], draws: name ? [{ name, line, path: here.path, module: here.module, res: here.res }] : [] };
  }
  if (word === "concerns") return { routes: [], draws: concernsAt(here, symbolsIn(rest), line) };
  if (word === "mount") {
    const at = /=>\s*["']([^"']*)["']/.exec(rest)?.[1] ?? optionOf(rest, "at");
    return { routes: at ? [{ m: "ANY", p: urlOfParts(here.path, at), line, isMount: true }] : [] };
  }
  return { routes: [] };
}

// Rails joins what comes before the options into the path: scope :api, "v1", module: :api.
function positionalsIn(rest) {
  const found = [];
  for (let m = POSITIONAL.exec(rest), at = 0; m; m = POSITIONAL.exec(rest.slice(at))) {
    found.push(m[2] ?? m[3]);
    at += m[0].length;
  }
  return found;
}

// Rails: `resources` stands for seven actions, `resource` for six (no index, no :id, plural controller name).
function resourceRoutes(here, isSingular, rest, line) {
  const names = symbolsIn(rest);
  const module = joinFolders(here.module, optionOf(rest, "module") ?? "");
  const concerns = listOf(optionOf(rest, "concerns", true)) ?? [];
  const only = listOf(optionOf(rest, "only", true));
  const except = listOf(optionOf(rest, "except", true)) ?? [];
  const param = optionOf(rest, "param") ?? "id";
  const routes = [];
  const draws = [];
  let inside = null;
  for (const name of names) {
    const controller = joinFolders(module, optionOf(rest, "controller") ?? (isSingular ? pluralOf(name) : name));
    const collection = urlOfParts(here.path, optionOf(rest, "path") ?? name);
    const member = isSingular ? collection : `${collection}/:${param}`;
    for (const [m, isMember, after, action] of RESOURCE_ROUTES) {
      if ((isSingular && action === "index") || (only && !only.includes(action)) || except.includes(action)) continue;
      routes.push({ m, p: `${isMember ? member : collection}${after}`, line, controller, action });
    }
    const own = { path: isSingular ? collection : `${collection}/:${singularOf(name)}_${param}`, module, res: { controller, member, collection } };
    draws.push(...concernsAt(own, concerns, line));
    inside ??= own;
  }
  return { routes, draws, inside };
}

// The names before the options: resources :orders, :refunds, only: :index.
const symbolsIn = (rest) => all(/:(\w+)/g, rest.split(/(?:^|,)\s*(?:\w+:(?!:)|:\w+\s*=>)/)[0]).map((m) => m[1]);

// Rails: `to:` or `=>` names "controller#action"; in a resource's block `post :refund` names an action, and `on:` puts it under the member or collection.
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

function optionOf(rest, key, isRaw = false) {
  const raw = new RegExp(`(?:\\b${key}:\\s*|:${key}\\s*=>\\s*)(\\[[^\\]]*\\]|%[iw]\\[[^\\]]*\\]|:\\w+|"[^"]*"|'[^']*')`).exec(rest)?.[1];
  if (raw === undefined) return null;
  return isRaw ? raw : valueOf(raw);
}

const valueOf = (raw) => raw.trim().replace(/^:/, "").replace(/^(['"])(.*)\1$/, "$2");
const listOf = (raw) => (raw === null ? null : raw.replace(/^%[iw]/, "").replace(/[[\]]/g, "").split(/[\s,]+/).filter(Boolean).map(valueOf));
const joinFolders = (...parts) => parts.join("/").split("/").filter(Boolean).join("/");
