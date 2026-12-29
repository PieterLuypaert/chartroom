import { describe, expect, test } from "bun:test";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { withoutJsComments } from "../draw/extract/js-comments.js";
import { resolverFor } from "../draw/resolve.js";

function linked(sources) {
  const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
  const { routes, links } = connect(files, resolverFor(files));
  return {
    routes: routes.map((route) => `${route.m} ${route.p}`),
    http: links.filter((link) => link.k === "http").map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`),
    imports: links.filter((link) => link.k === "import").map((link) => `${link.a} > ${link.b}`),
  };
}

describe("comments in JavaScript and TypeScript", () => {
  const linesOf = (code) => linked({ "page.ts": code, "ui.ts": "export const Button = 1;\n" }).imports;

  test("hide no import", () => {
    for (const code of [
      "import {\n  Button, // the primary one\n  Dialog,\n} from './ui';",
      "import {\n  Button,\n  // Dialog,\n} from './ui';",
      "import { Button /* , Dialog */ } from './ui';",
      "const ui = () => import(/* webpackChunkName: \"ui\" */ './ui');",
      "/* the page */ import { Button } from './ui';",
      "/** @type {import('./ui').Button} */\nconst button = null;",
    ]) expect([code, linesOf(code)]).toEqual([code, ["page.ts > ui.ts"]]);
    expect(extract("page.ts", "import {\n  Button, // the primary one\n  // Dialog,\n  Card,\n} from './ui';").imports).toEqual([{ spec: "./ui", names: ["Button", "Card"] }]);
  });

  test("hold no import, endpoint, request or mount", () => {
    for (const code of ["// const Dialog = lazy(() => import('./ui'))", "// const ui = require('./ui')", "/*\nimport { Button } from './ui';\nconst ui = require('./ui');\n*/", "start(); // import('./ui')"]) expect([code, linesOf(code)]).toEqual([code, []]);
    const found = extract("app.ts", "// app.get('/old', old)\n/* app.get('/older', older); */\n// fetch('/api/old')\n/* axios.get('/api/older') */\n// app.use('/v1', orders)\napp.get('/new', now);\n");
    expect([found.routes, found.requests, found.mounts]).toEqual([[{ m: "GET", p: "/new", line: 6 }], [], []]);
  });

  test("are told from what only looks like one, and leave every line its number", () => {
    for (const code of [
      "fetch('https://api.shop.com/orders');", "const a = \"/* no */\";", "const b = `// ${c ? `// ${d}` : '/*'} */`;", "const e = /https?:\\/\\/[^/*]+/g;", "const f = 'it\\'s // here';",
      "<a href=\"//cdn.shop.com\">See http://shop.com</a>", "<p>Don't</p>", "const g = 4 / 2; const h = g / 1;", "const open = \"/*\"; const close = '*/';", "/* never closed",
    ]) expect(withoutJsComments(code)).toBe(code);
    expect(withoutJsComments("a(); // one\nb(/* two\n three */ 1);\n// four")).toBe("a();  \nb( \n 1);\n ");
    expect(withoutJsComments("<p>Don't</p>; // gone\nx")).toBe("<p>Don't</p>;  \nx");
  });
});

describe("requests in JavaScript and TypeScript", () => {
  const LIST = "router.get('/api/orders', list);\nrouter.get('/api/orders/:id', one);\n";
  const askedBy = (code) => linked({ "server.ts": LIST, "web.ts": code }).http;

  test("are read with a type before their brackets", () => {
    for (const call of ["axios.get<Order[]>('/api/orders')", "api.get<ApiResponse<Order[]>>('/api/orders')", "this.http.get<Order[]>('/api/orders')", "$fetch<Order[]>('/api/orders')", "axios.get<\n  Page<Map<string, Order>>\n>('/api/orders')"]) {
      expect([call, askedBy(call)]).toEqual([call, ["web.ts > server.ts GET /api/orders"]]);
    }
  });

  test("count what is joined to a path as a part of it", () => {
    for (const call of ["axios.get('/api/orders/' + id)", "axios.get('/api/orders/' + order.id, { params })", "fetch('/api/orders/' + encodeURIComponent(id))", "axios.get(\"/api/orders/\" + ids[0] + '?full=1')"]) {
      expect([call, askedBy(call)]).toEqual([call, ["web.ts > server.ts GET /api/orders/:id"]]);
    }
    const { requests } = extract("web.ts", "axios.post('/orders/' + id + '/refund');\nfetch('/orders/' + String(id), { method: 'DELETE' });\n");
    expect(requests.map((one) => `${one.m} ${one.path}`).sort()).toEqual(["DELETE /orders/:p", "POST /orders/:p/refund"]);
  });

  test("stay as they are when the path is whole", () => {
    for (const call of ["axios.get('/api/orders', { params: { a: 1 + b } })", "axios.get('/api/orders/')", "axios.get('/api/orders' + query)", "axios.get('/api/orders?page=' + page)"]) {
      expect([call, askedBy(call)]).toEqual([call, ["web.ts > server.ts GET /api/orders"]]);
    }
  });

  test("with a variable part lead to the endpoint with a parameter, also with a fixed path beside it", () => {
    const asks = "fetch(`/api/orders/${id}`);\n";
    expect(linked({ "app/api/orders/[id]/route.ts": "export async function GET() {}\n", "app/api/orders/stats/route.ts": "export async function GET() {}\n", "web.ts": asks }).http).toEqual(["web.ts > app/api/orders/[id]/route.ts GET /api/orders/:id"]);
    expect(linked({ "server.ts": "app.get('/api/orders/stats', stats);\napp.get('/api/orders/:id', one);\n", "web.ts": asks }).http).toEqual(["web.ts > server.ts GET /api/orders/:id"]);
    expect(linked({ "server.ts": "app.get('/api/orders/stats', stats);\napp.get('/api/orders/:id', one);\n", "web.ts": "fetch('/api/orders/stats');\n" }).http).toEqual(["web.ts > server.ts GET /api/orders/stats"]);
    expect(linked({ "config/application.rb": "", "config/routes.rb": "Rails.application.routes.draw do\n  resources :orders\nend\n", "app/controllers/orders_controller.rb": "class OrdersController\n  def show\n  end\nend\n", "web.ts": "axios.get(`/orders/${id}`);\n" }).http).toEqual(["web.ts > app/controllers/orders_controller.rb GET /orders/:id"]);
  });

  test("answered by the same endpoint in two files are still a tie, without a line", () => {
    const one = "app.get('/api/orders/:id', one);\n";
    expect(linked({ "a.ts": one, "b.ts": one, "web.ts": "fetch(`/api/orders/${id}`);\n" }).http).toEqual([]);
  });
});
