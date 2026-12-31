import { describe, expect, test } from "bun:test";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";

const linked = (sources) => {
  const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
  return connect(files, resolverFor(files)).links.filter((link) => link.k === "http").map((link) => `${link.b} ${link.labels.join(", ")}`);
};
const asks = (code, path = "web.ts") => extract(path, code).requests.map(({ m, host, path: url }) => `${m} ${host ?? ""}${url}`);
const SERVER = "app.post('/orders', create);\napp.get('/orders', all);\napp.get('/orders/:id', one);\napp.delete('/orders/:id', remove);\n";
const answers = (code, path = "web.ts") => linked({ "server.ts": SERVER, [path]: code });

describe("the method of a fetch", () => {
  test("is GET when it names none, also when another method answers first or in another file", () => {
    expect(answers("const orders = await fetch('/orders').then((r) => r.json());")).toEqual(["server.ts GET /orders"]);
    expect(linked({ "a.ts": "app.post('/orders', create);", "b.ts": "app.get('/orders', all);", "web.ts": "fetch('/orders', { headers: { method: 'x' } });" })).toEqual(["b.ts GET /orders"]);
    for (const call of ["fetch('/orders')", "fetch('/orders', { headers })", "fetch('/orders', { body: JSON.stringify({ method: 'POST' }) })", "$fetch('/orders', {})", "fetch('/orders',)"]) expect([call, asks(call)]).toEqual([call, ["GET /orders"]]);
  });

  test("is read wherever it stands in the options", () => {
    expect(answers("await fetch(`/orders/${id}`, {\n  headers: { Authorization: `Bearer ${getToken()}` },\n  method: 'DELETE',\n});")).toEqual(["server.ts DELETE /orders/:id"]);
    for (const call of ["fetch('/orders', { method: 'POST' })", "fetch('/orders', { body: f(')', a(b)), method: \"post\" })", "fetch('/orders', { 'method': `POST` })", "fetch('/orders', withToken({ method: 'POST' }))", "fetch('/orders', { ...base, method: 'POST' as const })"]) {
      expect([call, asks(call)]).toEqual([call, ["POST /orders"]]);
    }
  });

  test("is GET with something made or awaited joined to its address", () => {
    for (const [call, to] of [
      ["fetch('/orders?' + new URLSearchParams(filter))", "GET /orders"], ["fetch('/orders?' + new URLSearchParams({ page: next(1) }).toString())", "GET /orders"],
      ["fetch('/orders/' + await currentId())", "GET /orders/:id"], ["fetch('/orders/' + (await current()).id)", "GET /orders/:id"], ["fetch(await base() + '/orders')", "GET /orders"],
    ]) expect([call, answers(call)]).toEqual([call, [`server.ts ${to}`]]);
    expect(asks("fetch('/orders/' + await currentId(), { method: 'DELETE' });")).toEqual(["DELETE /orders/:p"]);
    expect(asks("fetch('/orders/' + newest);")).toEqual(["GET /orders/:p"]);
  });

  test("counts as any when it is a variable or can come from one", () => {
    for (const options of ["{ method }", "{ method: verb }", "{ method: isNew ? 'POST' : 'PUT' }", "options", "{ ...options }", "isNew ? { method: 'POST' } : { method: 'PUT' }", "{ method: 'HEAD' }"]) {
      expect([options, asks(`fetch('/orders', ${options})`)]).toEqual([options, ["ANY /orders"]]);
    }
  });
});

test("a stand-in of Mock Service Worker asks for nothing, another http still does", () => {
  const mocks = "http.get('/orders', () => HttpResponse.json([]));\nhttp.post('/orders', make);\n";
  for (const from of ["import { http, HttpResponse } from 'msw';", "import { HttpResponse, http } from 'msw/core';", "const { http } = require('msw');"]) expect([from, asks(`${from}\n${mocks}`)]).toEqual([from, []]);
  for (const from of ["import { http } from './http';", "import http from 'axios';", "constructor(private http: HttpClient) {}"]) expect([from, asks(`${from}\n${mocks}`)]).toEqual([from, ["GET /orders", "POST /orders"]]);
  expect(asks(`import { http } from 'msw';\nimport axios from 'axios';\n${mocks}axios.get('/orders');`)).toEqual(["GET /orders"]);
});

describe("the address of a request", () => {
  test("holds a variable part with a quote in it", () => {
    for (const [call, to] of [["fetch(`/orders?ids=${ids.join(',')}`)", "GET /orders"], ["axios.get(`/orders?page=${page ?? ''}`)", "GET /orders"], ["axios.get(`/orders/${params.get('id')}`)", "GET /orders/:id"], ['axios.get(`/orders/${id ? id : "new"}`)', "GET /orders/:id"], ["axios.get(`/orders/${`${a}-${b['x']}`}`)", "GET /orders/:id"]]) {
      expect([call, answers(call)]).toEqual([call, [`server.ts ${to}`]]);
    }
    for (const call of [`client.get(f"/orders/{order['id']}")`, `client.get(f"/orders/{order["id"]}")`, `requests.get(f'{BASE}/orders/{ids["a"]}?full={"yes"}')`]) expect([call, answers(call, "tests/test_orders.py")]).toEqual([call, ["server.ts GET /orders/:id"]]);
  });

  test("leaves out a variable right after a name, as when it is joined", () => {
    for (const call of ["axios.get(`/orders${query}`)", "axios.get('/orders' + query)", "axios.get(`/orders${a}${b}`)"]) expect([call, answers(call)]).toEqual([call, ["server.ts GET /orders"]]);
    expect(asks("axios.get(`/orders/${id}${query}`); axios.get(`/files/${name}.json`);")).toEqual(["GET /orders/:p:p", "GET /files/:p.json"]);
  });

  test("starts after a base in a variable", () => {
    for (const [call, to] of [["axios.get(API_URL + '/orders')", "GET /orders"], ["axios.get(API_URL + '/orders/' + id)", "GET /orders/:id"], ['fetch(process.env.REACT_APP_API_URL + "/orders")', "GET /orders"], ["axios.get(this.base() + `/orders/${id}`)", "GET /orders/:id"]]) {
      expect([call, answers(call)]).toEqual([call, [`server.ts ${to}`]]);
    }
    for (const [call, to] of [["requests.get(BASE_URL + '/orders')", "GET /orders"], ["requests.get(settings.base_url + '/orders/' + str(id))", "GET /orders/:id"], ["client.get('/orders/' + str(order.id))", "GET /orders/:id"]]) {
      expect([call, answers(call, "tests/test_orders.py")]).toEqual([call, [`server.ts ${to}`]]);
    }
  });

  test("is none for a request that is only a variable", () => {
    for (const call of ["axios.get(url)", "fetch(url, { method: 'POST' })", "axios.get(base + path)", "fetch(new Request('/orders'))", "fetch(await url())", "axios.get('')", "fetch(`${url}`)", "http.get(key + 'x')"]) expect([call, asks(call)]).toEqual([call, []]);
    for (const call of ["requests.get(url)", "requests.get(base + path)", "client.get(key)", "session.get('key')"]) expect([call, asks(call, "a.py")]).toEqual([call, []]);
  });

  test("ends where its quote does, whatever comes after", () => {
    expect(asks("fetch(`/orders/${id`);\nfetch('/ports');")).toContain("GET /ports");
    expect(asks('client.get(f"/orders/{id")\nclient.get("/ports")\nclient.get("""/tides""")\n', "a.py")).toEqual(["GET /ports", "GET /tides"]);
  });
});

describe("an endpoint in a test", () => {
  const web = { "web/a.js": "axios.get('/api/orders');\n" };

  test("leaves a request to the app, with a mock server and with a handler's test in Go", () => {
    const mock = "const app = express();\napp.get('/api/orders', (req, res) => res.json([]));\n";
    const app = { "server/app.js": "const app = express();\napp.get('/api/orders', list);\n" };
    expect(linked({ ...web, ...app, "e2e/mock-server.js": mock })).toEqual(["server/app.js GET /api/orders"]);
    expect(linked({ ...web, "a/app.js": "const app = express();\napp.get('/orders', list);\n", "tests/mock.js": mock })).toEqual(["a/app.js GET /orders"]);
    const inGo = (name) => `package server\n\nfunc ${name}(r *gin.Engine) {\n\tr.GET("/api/orders", h.List)\n}\n`;
    expect(linked({ ...web, "server/routes.go": inGo("Setup"), "server/orders_test.go": inGo("TestList") })).toEqual(["server/routes.go GET /api/orders"]);
    expect(linked({ ...web, ...app, "admin/app.js": app["server/app.js"], "tests/mock.js": mock })).toEqual([]);
  });

  test("answers when no other does", () => {
    const mock = "const app = express();\napp.get('/pay/tokens', make);\n";
    expect(linked({ "server/app.js": SERVER, "tests/mock.js": mock, "tests/pay.test.js": "axios.get('/pay/tokens');\n" })).toEqual(["tests/mock.js GET /pay/tokens"]);
  });
});
