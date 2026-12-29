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

describe("the address of a request", () => {
  test("holds a variable part with a quote in it", () => {
    for (const [call, to] of [["axios.get(`/orders?page=${page ?? ''}`)", "GET /orders"], ["axios.get(`/orders/${params.get('id')}`)", "GET /orders/:id"], ['axios.get(`/orders/${id ? id : "new"}`)', "GET /orders/:id"], ["axios.get(`/orders/${`${a}-${b['x']}`}`)", "GET /orders/:id"]]) {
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
    for (const call of ["axios.get(url)", "fetch(url, { method: 'POST' })", "axios.get(base + path)", "fetch(new Request('/orders'))", "axios.get('')", "fetch(`${url}`)", "http.get(key + 'x')"]) expect([call, asks(call)]).toEqual([call, []]);
    for (const call of ["requests.get(url)", "requests.get(base + path)", "client.get(key)", "session.get('key')"]) expect([call, asks(call, "a.py")]).toEqual([call, []]);
  });

  test("ends where its quote does, whatever comes after", () => {
    expect(asks("axios.get(`/orders/${id`);\naxios.get('/ports');")).toContain("GET /ports");
    expect(asks('client.get(f"/orders/{id")\nclient.get("/ports")\nclient.get("""/tides""")\n', "a.py")).toEqual(["GET /ports", "GET /tides"]);
  });
});
