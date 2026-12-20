import { pluralOf, singularOf } from "./inflect.js";
import { all, METHODS } from "./text.js";

// Rails: `namespace` and `scope` prefix a path and a controller folder; routes in a `resources` block nest under /orders/:order_id; `draw(:admin)` loads config/routes/admin.rb in place.
const RESOURCE_ROUTES = [["GET", false, "", "index"], ["GET", false, "/new", "new"], ["POST", false, "", "create"], ["GET", true, "", "show"], ["GET", true, "/edit", "edit"], ["PATCH", true, "", "update"], ["PUT", true, "", "update"], ["DELETE", true, "", "destroy"]];
const ROUTE_VERBS = new Set(["get", "post", "put", "patch", "delete", "match"]);
const urlOfParts = (...parts) => `/${parts.join("/").replace(/\([^)]*\)/g, "").split("/").filter(Boolean).join("/")}`;

const AROUND = { controller: "", member: "", collection: "", isAround: true };

export function railsRoutesOf(text, isDrawn) {
  const routes = [];
  const draws = [];
  const stack = [{ path: "", module: "", res: isDrawn ? AROUND : null, under: null }];
  text.split("\n").forEach((raw, at) => {
    const code = raw.replace(/(^|\s)#(?!\{).*$/, "");
    const m = /^\s*(\w+)\s*\(?\s*(.*?)\)?\s*$/.exec(code);
    if (!m) return;
    const [, word, rest] = m;
    const here = stack.at(-1);
    if (word === "end") {
      if (stack.length > 1) stack.pop();
      return;
    }
    const isBlock = /\bdo(\s*\|[^|]*\|)?$/.test(rest) || /^(if|unless|case|while|until|begin|def)$/.test(word);
    const found = routeLine(here, word, rest.replace(/\s*\bdo(\s*\|[^|]*\|)?$/, ""), at + 1);
    routes.push(...found.routes.map((route) => (here.under && !route.under ? { ...route, under: here.under } : route)));
    if (found.draw) draws.push(found.draw);
    if (isBlock) stack.push(found.inside ?? here);
  });
  return { routes, draws };
}

function routeLine(here, word, rest, line) {
  if (word === "namespace") {
    const name = valueOf(rest.split(",")[0]);
    return { routes: [], inside: { path: urlOfParts(here.path, optionOf(rest, "path") ?? name), module: joinFolders(here.module, name), res: null } };
  }
  if (word === "scope") {
    const path = /^(['"])([^'"]*)\1/.exec(rest)?.[2] ?? optionOf(rest, "path") ?? "";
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
    return { routes: [], draw: name && { name, line, path: here.path, module: here.module, res: here.res } };
  }
  if (word === "mount") {
    const at = /=>\s*["']([^"']*)["']/.exec(rest)?.[1] ?? optionOf(rest, "at");
    return { routes: at ? [{ m: "ANY", p: urlOfParts(here.path, at), line, isMount: true }] : [] };
  }
  return { routes: [] };
}

// Rails: `resources` stands for seven actions, `resource` for six (no index, no :id, plural controller name).
function resourceRoutes(here, isSingular, rest, line) {
  const names = all(/:(\w+)/g, rest.split(/(?:^|,)\s*(?:\w+:(?!:)|:\w+\s*=>)/)[0]).map((m) => m[1]);
  const only = listOf(optionOf(rest, "only", true));
  const except = listOf(optionOf(rest, "except", true)) ?? [];
  const param = optionOf(rest, "param") ?? "id";
  const routes = [];
  let inside = null;
  for (const name of names) {
    const controller = joinFolders(here.module, optionOf(rest, "controller") ?? (isSingular ? pluralOf(name) : name));
    const collection = urlOfParts(here.path, optionOf(rest, "path") ?? name);
    const member = isSingular ? collection : `${collection}/:${param}`;
    for (const [m, isMember, after, action] of RESOURCE_ROUTES) {
      if ((isSingular && action === "index") || (only && !only.includes(action)) || except.includes(action)) continue;
      routes.push({ m, p: `${isMember ? member : collection}${after}`, line, controller, action });
    }
    inside ??= { path: isSingular ? collection : `${collection}/:${singularOf(name)}_${param}`, module: here.module, res: { controller, member, collection } };
  }
  return { routes, inside };
}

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
