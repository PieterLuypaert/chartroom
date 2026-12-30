import { describe, expect, test } from "bun:test";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";

const read = (sources) => {
  const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
  const { routes, links } = connect(files, resolverFor(files));
  return { routes: routes.map((route) => `${route.m} ${route.p}`), http: links.filter((link) => link.k === "http").map((link) => `${link.b} ${link.labels.join(", ")}`) };
};
const routesOf = (path, text) => extract(path, text).routes.map((route) => `${route.m} ${route.p}`);
const requestsOf = (path, text) => extract(path, text).requests.map((request) => `${request.m} ${request.path}`);

describe("what is commented out", () => {
  const cases = {
    "a.py": ["# @app.get('/orders/old')\n# client.get('/ports/old')\n", "@app.get('/orders')  # @app.get('/orders/old')\ndef all(): client.get('/ports')  # client.get('/ports/old')\n"],
    "a.go": ['// r.GET("/orders/old", old)\n/* r.GET("/orders/older", old)\nhttp.Get("http://localhost/ports/old") */\n', 'r.GET("/orders", all) // r.GET("/orders/old", old)\nhttp.Get("http://localhost/ports")\n'],
    "a.php": ["<?php\n// #[Route('/orders/old')]\n# #[Route('/orders/old')]\n/* #[Route('/orders/older')] */\n/** #[Route('/orders/oldest')] */\n", "#[Route('/orders', methods: ['GET'])]\n"],
  };
  for (const [path, [old, code]] of Object.entries(cases)) {
    test(`gives no endpoint and no request in ${path.slice(2)}, and every line keeps its number`, () => {
      expect([routesOf(path, old), requestsOf(path, old)]).toEqual([[], []]);
      expect([routesOf(path, old + code), requestsOf(path, old + code)]).toEqual([["GET /orders"], path === "a.php" ? [] : ["GET /ports"]]);
      expect(extract(path, old + code).routes[0].line).toBe(old.split("\n").length);
    });
  }

  test("is told from a # or // inside a string", () => {
    expect(requestsOf("a.py", `x = "# no comment"; client.get("http://localhost/ports#top"); s = '''\n# text "quoted"\n'''; client.get('/orders')\n`)).toEqual(["GET /ports", "GET /orders"]);
    expect(routesOf("a.go", 'docs := "http://ports.test"; r.GET("/ports", all); raw := `// "`; r.GET("/orders", all); c := \'"\'; r.GET("/tides", all)\n')).toEqual(["GET /ports", "GET /orders", "GET /tides"]);
    expect(routesOf("a.php", `<a href=http://ports.test>it's</a> <?php $a = 'http://x'; $b = "# \\" //"; $c = <<<SQL\n  it's # here\n  SQL; ?> don't // <?php\n// #[Route('/old')]\n#[Route('/orders', methods: ['GET'])] ?>\nit's <?php\n// #[Route('/old')]\n`)).toEqual(["GET /orders"]);
  });

  test("still holds Symfony's @Route in a doc comment", () => {
    expect(routesOf("a.php", '<?php\n/**\n * Shows // one.\n * @Route("/orders/{id}", methods={"GET"})\n */\n')).toEqual(["GET /orders/:id"]);
  });
});

describe("sample code in a text", () => {
  const all = (path, text) => {
    const { imports, routes, requests, mounts, defs } = extract(path, text);
    return { imports: imports.map((one) => one.spec), routes: routes.map((one) => `${one.m} ${one.p}:${one.line}`), requests: requests.map((one) => `${one.m} ${one.path}:${one.line}`), mounts: mounts.map((one) => one.prefix), defs };
  };

  test("gives nothing in a Python docstring or in another text of more lines", () => {
    const sample = "    from app.billing import charge\n    import stripe\n    app.include_router(orders, prefix='/api')\n    @app.get('/admin/orders')\n    def orders(): ...\n    client.get('/ports')\n";
    for (const quote of ['"""', "'''"]) for (const start of ["", "r", "HELP = ", "print(", "def guard():\n    "]) {
      const code = `${start}${quote}Who may do what.\n\n${sample}${quote}${start === "print(" ? ")" : ""}\nfrom app import db\n@app.get('/orders')\ndef all(): client.get('/tides')\n`;
      const lines = code.split("\n").length;
      expect([start, all("a.py", code)]).toEqual([start, { imports: ["app"], routes: [`GET /orders:${lines - 2}`], requests: [`GET /tides:${lines - 1}`], mounts: [], defs: start.startsWith("def") ? ["guard", "all"] : ["all"] }]);
    }
    expect(all("a.py", '"""Use @app.get("/old") for this."""\n@app.get("/new")\ndef a(): requests.get(f"""{BASE}/ports/{id}""")\n')).toMatchObject({ routes: ["GET /new:2"], requests: ["GET /ports/:p:3"] });
  });

  test("gives nothing in a JavaScript template string, save what is the address itself or stands in ${…}", () => {
    const sample = 'import { Button } from "../components/Button";\nimport Stripe from "stripe";\nconst fs = require("fs");\napp.use("/api", orders);\napp.get("/webhooks", take);\nawait fetch("/api/orders");\nexport const old = 1;\n';
    const code = `import { Code } from "./Code";\nconst sample = \`\n${sample}\`;\napp.get(\`/orders\`, all);\napp.use(\`/v1\`, routes);\nfetch(\`/ports/\${id}\`, { method: \`PUT\` });\nfetch(\`\${base}/tides?near="\${port}"\`);\nexport const page = html\`\n  <a href="\${link("x")}">\${await fetch("/links")}</a>\n  \${rows.map((row) => \`<b>\${axios.get("/rows")} app.get("/no")</b>\`)}\n\`;\n`;
    expect(all("docs.tsx", code)).toEqual({ imports: ["./Code"], routes: ["GET /orders:11"], requests: ["PUT /ports/:p:13", "GET /tides:14", "GET /links:16", "GET /rows:17"], mounts: ["/v1"], defs: ["page"] });
  });
});

describe("Symfony's routes", () => {
  test("have their methods wherever these stand", () => {
    const code = ["<?php", "#[Route('/orders')]", "class OrderController {", "  #[Route('/{id}', name: 'order_show', requirements: ['id' => '\\d+)'], methods: ['GET'])]", "  public function show() {}", "  #[Route(", "    '/{id}/refund',", "    name: 'order_refund',", "    methods: ['GET', 'POST'],", "  )]", "  public function refund() {}", "  /**", '   * @Route("/{id}/label",', '   *   requirements={"id"="\\d+"},', '   *   methods={"PUT"}', "   * )", "   */", "  public function label() {}", "  #[Route('/{id}', methods: 'DELETE')]", "  public function remove() {}", "  #[Route('/any', requirements: ['methods' => 'x'])]", "  public function any() {}", "}"].join("\n");
    expect(routesOf("src/OrderController.php", code)).toEqual(["GET /orders/:id", "GET /orders/:id/refund", "POST /orders/:id/refund", "PUT /orders/:id/label", "DELETE /orders/:id", "ANY /orders/any"]);
  });
});

describe("Go's routes", () => {
  test("stand under the path of their group, also of a group in a group", () => {
    const server = ["func Orders(r *gin.Engine) {", '  orders := r.Group("/api/orders", auth())', '  orders.GET("", all)', '  orders.GET("/:id", one)', '  admin := orders.Group("/admin")', "  {", '    admin.POST("/refund", refund)', "  }", '  r.GET("/health", ok)', "}", "func Ports(e *echo.Echo) {", '  orders := e.Group("/api/ports")', '  orders.GET("", ports)', '  cache.Get("")', '  cache.Get("key")', "}", "func (s *Server) Setup() {", '  s.api = s.app.Group("/v1")', '  s.api.Get("/tides", tides)', "}"].join("\n");
    const { routes, http } = read({ "main.go": server, "web.ts": "axios.get('/api/orders'); axios.get(`/api/orders/${id}`); axios.post('/api/orders/admin/refund');" });
    expect(routes).toEqual(["GET /api/orders", "GET /api/orders/:id", "POST /api/orders/admin/refund", "GET /health", "GET /api/ports", "GET /v1/tides"]);
    expect(http).toEqual(["main.go GET /api/orders, GET /api/orders/:id, POST /api/orders/admin/refund"]);
  });
});

describe("Go's routes in chi and gorilla/mux", () => {
  test("stand under the Route they are written in, also one inside another", () => {
    const server = `func main() {
	r := chi.NewRouter()
	r.Get("/", index)
	r.Route("/orders", func(r chi.Router) {
		r.Use(paged("}"))
		r.Get("/", list)
		r.With(auth, limit("(")).Post("/", create)
		r.Route("/{orderID}", func(one chi.Router) {
			one.Get("/", get)
			one.Delete("/lines/{line:[0-9]+}", remove)
			r.Put("/all", all)
		})
		r.Group(func(admin chi.Router) {
			admin.Get("/refunds", refunds)
		})
	})
	r.With(auth).Route("/users", func(users chi.Router) {
		users.Get("/", people)
	})
	r.Get("/health", ok)
}
func Other(r chi.Router) {
	r.Get("/ports", ports)
}
`;
    const { routes, http } = read({ "main.go": server, "web.ts": "fetch('/orders'); fetch(`/orders/${id}`); fetch('/users'); fetch('/orders', { method: 'POST' });" });
    expect(routes).toEqual(["GET /", "GET /orders", "POST /orders", "GET /orders/:orderID", "DELETE /orders/:orderID/lines/:line", "PUT /orders/all", "GET /orders/refunds", "GET /users", "GET /health", "GET /ports"]);
    expect(http).toEqual(["main.go GET /orders, GET /orders/:orderID, GET /users, POST /orders"]);
  });

  test("have the path of their Subrouter, and the methods they are given", () => {
    const server = `func main() {
	r := mux.NewRouter()
	api := r.PathPrefix("/api/v1").Subrouter()
	api.Use(auth)
	api.HandleFunc("/orders", orders.List).Methods("GET")
	api.HandleFunc("/orders/{id}", orders.One(")")).Name("one").Methods("GET", http.MethodDelete, "OPTIONS")
	admin := api.PathPrefix("/admin").Schemes("https").Subrouter()
	admin.Handle("", handlers.Page()).Methods(http.MethodPost)
	r.HandleFunc("/health", ok)
	r.HandleFunc("GET /ready", ok)
}
`;
    const { routes, http } = read({ "main.go": server, "web.ts": "fetch('/api/v1/orders'); axios.delete(`/api/v1/orders/${id}`);" });
    expect(routes).toEqual(["GET /api/v1/orders", "GET /api/v1/orders/{id}", "DELETE /api/v1/orders/{id}", "POST /api/v1/admin", "ANY /health", "GET /ready"]);
    expect(http).toEqual(["main.go GET /api/v1/orders, DELETE /api/v1/orders/{id}"]);
    expect(extract("main.go", server).routes.map((route) => route.line)).toEqual([5, 6, 6, 8, 9, 10]);
  });

  test("are not taken from a request to another service", () => {
    const client = `func (c *Payments) Refund(id string) error {
	_, err := c.http.R().Post("/refunds")
	resp, err := c.http.R().SetPathParam("id", id).Get("/payments/{id}")
	other, err := c.newClient().Post("/payouts", body)
	return err
}
func Setup(e *echo.Echo) {
	e.GET("/orders", all).Name = "orders"
	e.Group("/v1", auth).GET("/tides", tides)
	s.Router().Delete("/orders/{id}", remove)
	ws.Route(ws.GET("/ports/{id}").To(port))
}
`;
    expect(routesOf("payments.go", client)).toEqual(["GET /orders", "GET /v1/tides", "DELETE /orders/:id", "GET /ports/:id"]);
  });
});

describe("Express and Hono routes", () => {
  const mountedAt = (code, name = "orders") => read({ "server.ts": `import ${name} from './routes/${name}';\nconst app = express();\napp.use('/api/${name}', ${name});\n`, [`routes/${name}.ts`]: `${code}\nexport default ${name};\n` }).routes;

  test("written as route(path) have an endpoint for each method", () => {
    const code = "const orders = Router();\norders.route('/').get(all).post(auth(')'), create);\norders\n  .route('/:id')\n  .get((req, res) => res.json(find(req.params.id)))\n  .put(validate(/[)'\"]/), update)\n  .delete(remove);\norders.get('/last', last);\n";
    expect(mountedAt(code)).toEqual(["GET /api/orders", "POST /api/orders", "GET /api/orders/:id", "PUT /api/orders/:id", "DELETE /api/orders/:id", "GET /api/orders/last"]);
    expect(extract("a.ts", code).routes.map((route) => route.line)).toEqual([2, 2, 5, 6, 7, 8]);
  });

  test("of a router made with require in place are read", () => {
    expect(mountedAt("const users = require('express').Router();\nusers.get('/', all);\n", "users")).toEqual(["GET /api/users"]);
  });

  test("chained to a router, or to one that is just made, are read", () => {
    for (const code of ["const orders = new Hono()\n  .get('/', (c) => c.json([]))\n  .use('*', cors())\n  .post('/', (c) => c.json({}, 201));", "const orders = new Hono<{ Bindings: Env }>();\nexport const routes = orders.get('/', list).post('/', make);"]) {
      expect([code, mountedAt(code)]).toEqual([code, ["GET /api/orders", "POST /api/orders"]]);
    }
    expect(routesOf("a.ts", "export default new Hono().get('/ports', all);")).toEqual(["GET /ports"]);
  });

  test("are not taken from what is no router, a mount or a client", () => {
    for (const code of ["cache.route('/').get(all);", "router.route('/v2', v2).with(x);", "axios.create().get('/orders');", "app.get('env');", "new Map().get('/x');", "router.route(path).get(all);"]) expect([code, routesOf("a.ts", code)]).toEqual([code, []]);
  });
});
