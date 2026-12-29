import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { readChart } from "../mods/chartroom/model.js";
import { searchChart, searchIndexOf } from "../mods/chartroom/search.js";

const chart = readChart(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const index = searchIndexOf(chart);
const find = (query) => searchChart(index, query);
const labels = (found) => found.map((one) => one.label);

describe("searchChart", () => {
  test("finds parts and files by name, those whose name starts with it first, parts before files", () => {
    expect(labels(find("server"))).toEqual(["Server", "Server connection", "Server start", "Server client"]);
  });

  test("finds an endpoint by its route, at the file that answers it", () => {
    expect(find("GET /ports")[0]).toMatchObject({ kind: "endpoint", label: "All ports", ref: "f:api/src/routes/ports.ts", focus: "api.routes", where: "Server › Requests", route: { m: "GET", p: "/ports" } });
  });

  test("places each card on the level it sits on", () => {
    const at = (query) => (({ ref, focus, where }) => ({ ref, focus, where }))(find(query)[0]);
    expect(at("requests")).toEqual({ ref: "n:api.routes", focus: "api", where: "Server" });
    expect(at("jobs")).toEqual({ ref: "n:jobs", focus: null, where: "Tide Tables" });
    expect(at("nightly")).toEqual({ ref: "f:jobs/fetch.py", focus: "jobs", where: "Jobs" });
    expect(at("warnings")).toEqual({ ref: "n:mail", focus: null, where: "Tide Tables" });
  });

  test("finds by a file's path and by what a card does", () => {
    expect(labels(find("kit/client"))).toEqual(["Server client"]);
    expect(labels(find("postgres"))).toEqual(["Database", "Database client"]);
  });

  test("needs every word of the query somewhere in a card", () => {
    expect(labels(find("spring tide"))).toEqual(["Spring tide warning", "Jobs"]);
    expect(find("tide banana")).toEqual([]);
  });

  test("finds nothing for nothing typed", () => {
    expect(find("")).toEqual([]);
    expect(find("   ")).toEqual([]);
  });

  test("puts what is typed exactly first: a route, a path or a name", () => {
    const orders = Array.from({ length: 30 }, (_, at) => ({ p: `part-${at}/src/index.ts`, n: "shop", name: `Start ${at}`, d: "" }));
    const files = [...orders, { p: "src/index.ts", n: "shop", name: "The very beginning of it all", d: "" }, { p: "orders.ts", n: "shop", name: "Orders and what is in them", d: "" }];
    const routes = [{ f: "orders.ts", m: "GET", p: "/orders/:id", name: "One order" }, { f: "orders.ts", m: "GET", p: "/orders", name: "All orders of a shop" }, { f: "orders.ts", m: "POST", p: "/orders", name: "Place an order in a shop" }, ...orders.map((one, at) => ({ f: one.p, m: "GET", p: `/orders/${at}/lines`, name: `L${at}` }))];
    const many = searchIndexOf(readChart(JSON.stringify({ schema: "chartroom/chart@1", nodes: [{ id: "shop", parent: null, label: "Shop" }], files, routes, links: [] })));
    expect(searchChart(many, "GET /orders")[0]).toMatchObject({ kind: "endpoint", label: "All orders of a shop" });
    expect(labels(searchChart(many, "/orders").slice(0, 2))).toEqual(["All orders of a shop", "Place an order in a shop"]);
    expect(searchChart(many, "src/index.ts")[0].ref).toBe("f:src/index.ts");
    expect(searchChart(many, "Start 12")[0].label).toBe("Start 12");
  });

  test("puts a file whose file name is typed exactly right after a whole path and a name", () => {
    const beside = ["create", "delete", "update", "find", "list", "invite", "block", "merge", "export", "import", "verify", "notify", "archive", "restore", "search", "lock", "unlock", "rename", "ban", "sync", "count"];
    const file = (p, name) => ({ p, n: "users", name, d: "" });
    const files = [...beside.map((one) => file(`src/actions/${one}-user.ts`, `${one} one`)), file("src/models/user.ts", "Everyone with an account"), file("src/user.ts/notes.ts", "user.ts and more"), file("a/User.ts", "The person who signs in to the app")];
    const first = (more, query) => searchChart(searchIndexOf(readChart(JSON.stringify({ schema: "chartroom/chart@1", nodes: [{ id: "users", parent: null, label: "Users" }], files: [...files, ...more], routes: [], links: [] }))), query).map((one) => one.ref);
    expect(first([], "user.ts").slice(0, 3)).toEqual(["f:src/models/user.ts", "f:a/User.ts", "f:src/user.ts/notes.ts"]);
    expect(first([], "USER.ts")[0]).toBe("f:src/models/user.ts");
    expect(first([file("user.ts", "Where all that there is to know about a user is kept"), file("z.ts", "user.ts")], "user.ts").slice(0, 3)).toEqual(["f:z.ts", "f:user.ts", "f:src/models/user.ts"]);
    expect(first([], "models/user.ts")).toEqual(["f:src/models/user.ts"]);
  });

  test("lists at most twenty", () => {
    const files = Array.from({ length: 30 }, (_, at) => ({ p: `ports/port-${at}.ts`, n: "ports", name: `Port ${at}`, d: "" }));
    const many = readChart(JSON.stringify({ schema: "chartroom/chart@1", nodes: [{ id: "ports", parent: null, label: "Ports" }], files, links: [] }));
    expect(searchChart(searchIndexOf(many), "port").length).toBe(20);
  });
});
