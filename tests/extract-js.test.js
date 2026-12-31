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

test("template strings that are never closed do not hold up the reading, however deep they go", () => {
  const found = extract("app.ts", `import { a } from "./a";\nfetch("/orders");\n${"fetch(`/x/${".repeat(300)}`);
  expect([found.imports.map((one) => one.spec), found.requests[0]?.path]).toEqual([["./a"], "/orders"]);
});

test("a regex in a template string hides no code below it, and a division is none", () => {
  const code = "const app = express();\napp.get('/orders', (req, res) => res.send(`orders of ${req.query.port}`));\nfetch('/tides');\napp.post('/ports', (req, res) => res.send(`saved ${req.body.name}\n`));\nconst db = require('./db');\napp.get('/tides', tides);\n";
  const readIn = (helper) => {
    const { routes, requests, imports } = extract("app.js", `${helper}\n${code}`);
    return [routes.map((one) => `${one.m} ${one.p}`), requests.map((one) => one.path), imports.map((one) => one.spec)];
  };
  for (const helper of [
    "const name = (v) => `<${v.replace(/`/g, '')}>`;", "const quote = (v) => `'${v.replace(/'/g, \"''\")}'`;", "const cell = (v) => `\"${v.replace(/\"/g, '\"\"')}\"`;", "const open = (v) => `${v.replace(/[{]/, '')}`;", "const close = (v) => `${v.split(/}/)[0]}`;", "const both = (v) => `${/[`'/]/.test(v) ? v : ''}`;",
    "const half = (a, b) => `${a / b}`;", "const rate = (a, b) => `${a / b} of ${(a + 1) / 2} or '${b / 2 / a}'`;",
  ]) expect([helper, readIn(helper)]).toEqual([helper, [["GET /orders", "POST /ports", "GET /tides"], ["/tides"], ["./db"]]]);
});

test("what a require or an import takes is named as the other file calls it", () => {
  const names = (code) => extract("a.js", code).imports;
  expect(names("const { pay, refund: giveBack, total = 0 } = require('./pay');\nconst db = require('../db');\nconst log = require('./log').debug;\nrequire('./setup');\n")).toEqual([{ spec: "./pay", names: ["pay", "refund", "total"] }, { spec: "../db", names: ["db"] }, { spec: "./log", names: ["log"] }, { spec: "./setup", names: [] }]);
  expect(names("import pay, { type Order, refund as giveBack } from './pay';\nimport { default as db } from './db';\nimport * as log from './log';\n")).toEqual([{ spec: "./pay", names: ["pay", "Order", "refund"] }, { spec: "./db", names: ["db"] }, { spec: "./log", names: [] }]);
});

describe("requests in JavaScript and TypeScript", () => {
  const LIST = "router.get('/api/orders', list);\nrouter.get('/api/orders/:id', one);\n";
  const askedBy = (code) => linked({ "server.ts": LIST, "web.ts": code }).http;

  test("are read with a type before their brackets", () => {
    for (const call of ["axios.get<Order[]>('/api/orders')", "api.get<ApiResponse<Order[]>>('/api/orders')", "this.http.get<Order[]>('/api/orders')", "$fetch<Order[]>('/api/orders')", "axios.get<\n  Page<Map<string, Order>>\n>('/api/orders')"]) {
      expect([call, askedBy(call)]).toEqual([call, ["web.ts > server.ts GET /api/orders"]]);
    }
  });

  test("are read with the method on the next line, as Prettier writes them", () => {
    for (const call of ["axios\n  .get('/api/orders')\n  .then(show)\n  .catch(fail)", "return this.http\n      .get<Order[]>('/api/orders')\n      .pipe(retry(2))", "api // the shop\n  .get('/api/orders')", "axios.\n  get('/api/orders')"]) {
      expect([call, askedBy(call)]).toEqual([call, ["web.ts > server.ts GET /api/orders"]]);
    }
    expect(extract("web.ts", "start();\naxios\n  .post('/api/orders', order);\n").requests).toEqual([{ m: "POST", host: null, path: "/api/orders", line: 2 }]);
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

describe("routers in JavaScript and TypeScript", () => {
  const WEB = "axios.get(`/api/orders/${id}`);\naxios.get('/api/orders');\n";
  const ROUTER = "const router = express.Router();\nrouter.get('/', list);\nrouter.get('/:id', one);\nmodule.exports = router;\n";
  const expected = { routes: ["GET /api/orders", "GET /api/orders/:id"], http: ["web.ts > routes/orders.js GET /api/orders/:id, GET /api/orders"] };
  const mountedBy = (app) => {
    const { routes, http } = linked({ "app.js": app, "routes/orders.js": ROUTER, "web.ts": WEB });
    return { routes, http };
  };

  test("are known by how they are made, whatever their name", () => {
    const { routes, http } = linked({ "app.js": "const { ordersRouter } = require('./routes/orders');\nimport { ordersRouter } from './routes/orders';\napp.use('/api/orders', ordersRouter);\n", "routes/orders.js": ROUTER.replaceAll("router", "ordersRouter"), "web.ts": WEB });
    expect({ routes, http }).toEqual(expected);
    for (const made of ["const shop$ = Router();", "let shop$ = new Hono<{ Bindings: Env }>();", "const shop$: Express = express();", "const shop$ = await Fastify({ logger: true });", "export const shop$ = new Router();"]) {
      expect([made, extract("a.ts", `${made}\nshop$.get<{ Params: { id: string } }>('/orders/:id', one);`).routes]).toEqual([made, [{ m: "GET", p: "/orders/:id", line: 2 }]]);
    }
  });

  test("are not taken from a cache or another call that gets", () => {
    const found = extract("a.ts", "const cache = new Map();\nconst myRouter = useRouter();\ncache.get('/key');\nmyRouter.get('/key');\nordersRouter.get('/orders');\n");
    expect(found.routes).toEqual([]);
  });

  test("named as a client is often named answer their paths and ask for none", () => {
    const found = extract("a.ts", "const api = new Hono();\napi.get('/orders', list);\n");
    expect([found.routes.map((route) => route.p), found.requests]).toEqual([["/orders"], []]);
    expect(extract("a.ts", "const api = axios.create({ baseURL });\napi.get('/orders');\n").requests).toHaveLength(1);
  });

  test("required where they are mounted get their path, as with a name", () => {
    for (const app of [
      "const orders = require('./routes/orders');\napp.use('/api/orders', orders);\n",
      "app.use('/api/orders', require('./routes/orders'));\n",
      "app.use('/api/orders', auth, require(\"./routes/orders\"));\n",
      "app.use(\n  '/api/orders',\n  cors({ origin: (from) => isOurs(from) }),\n  require('./routes/orders').router,\n);\n",
      "const orders = require('./routes/orders');\napp.use('/api/orders', auth('admin'), express.json(), orders);\n",
    ]) expect([app, mountedBy(app)]).toEqual([app, expected]);
  });

  test("are not mounted by a handler or a call beside a path", () => {
    expect(extract("a.js", "app.use('/files', express.static('public'));\napp.use('/x', (req, res) => { res.send(ok); });\n").mounts.filter((one) => one.spec)).toEqual([]);
  });
});
