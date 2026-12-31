import { describe, expect, test } from "bun:test";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";

const read = (sources) => {
  const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
  const { routes, links } = connect(files, resolverFor(files));
  return { routes: routes.map((route) => `${route.m} ${route.p}`), http: links.filter((link) => link.k === "http").map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`) };
};
const WEB = "axios.get('/api/orders');\naxios.get(`/api/orders/${id}`);\n";
const FOUND = { routes: ["GET /api/orders", "GET /api/orders/:id"], http: ["web.ts > routes/orders.ts GET /api/orders, GET /api/orders/:id"] };
const router = (name, exported) => `const ${name} = Router();\n${name}.get('/', all);\n${name}.get('/:id', one);\n${exported}\n`;

describe("a router renamed where it is mounted", () => {
  test("keeps its path in Express, with import and with require", () => {
    const cases = [
      ["import { router as ordersRouter } from './routes/orders';\napp.use('/api/orders', ordersRouter);", router("router", "export { router };")],
      ["import { router as ordersRouter } from './routes/orders';\napp.use('/api/orders', ordersRouter);", router("orders", "export { orders as router };")],
      ["import ordersRouter from './routes/orders';\napp.use('/api/orders', ordersRouter);", router("router", "export default router;")],
      ["import * as orders from './routes/orders';\napp.use('/api/orders', orders.router);", router("router", "export { router };")],
      ["const { ordersRouter } = require('./routes/orders');\napp.use('/api/orders', ordersRouter);", router("ordersRouter", "module.exports = { ordersRouter };")],
      ["const { router: ordersRouter, other } = require('./routes/orders');\napp.use('/api/orders', ordersRouter);", router("orders", "module.exports.router = orders;")],
      ["const orders = require('./routes/orders').router;\napp.use('/api/orders', orders);", router("router", "exports.router = router;")],
    ];
    for (const [app, orders] of cases) expect([app, read({ "app.ts": app, "routes/orders.ts": orders, "web.ts": WEB })]).toEqual([app, FOUND]);
  });

  test("keeps its path in FastAPI and in Flask", () => {
    const web = "axios.get(`/orders/${id}`);\naxios.post('/auth/login');\n";
    const found = read({
      "app/main.py": "from app.routers.orders import router as orders_router\nfrom .auth import auth as auth_bp\napp.include_router(orders_router, dependencies=[Depends(user)], prefix='/orders')\napp.register_blueprint(auth_bp, url_prefix='/auth')\n",
      "app/routers/orders.py": "router = APIRouter()\n@router.get('/{id}')\ndef one(id): ...\n",
      "app/auth.py": "auth = Blueprint('auth', __name__)\n@auth.route('/login', methods=['POST'])\ndef login(): ...\n",
      "web.ts": web,
    });
    expect(found).toEqual({ routes: ["GET /orders/:id", "POST /auth/login"], http: ["web.ts > app/routers/orders.py GET /orders/:id", "web.ts > app/auth.py POST /auth/login"] });
  });
});

describe("a router in Express", () => {
  test("mounted in the file it is made in has that path, also when the app is handed to the file", () => {
    for (const orders of [
      "module.exports = app => {\n  const router = express.Router();\n  router.get('/', all);\n  router.get('/:id', one);\n  app.use('/api/orders', router);\n};\n",
      "const router = Router();\nrouter.route('/').get(all);\nrouter.get('/:id', one);\nexport default (app) => app.use('/api/orders', auth, router);\n",
    ]) expect([orders, read({ "server.ts": "require('./routes/orders')(app);", "routes/orders.ts": orders, "web.ts": WEB })]).toEqual([orders, FOUND]);
    expect(read({ "a.js": "module.exports = app => {\n  const router = Router();\n  router.get('/me', me);\n  app.get('/health', ok);\n  app.use('/api', router);\n};\n" }).routes).toEqual(["GET /api/me", "GET /health"]);
  });

  test("mounted without a path has that of the one it is mounted on", () => {
    const app = "import routes from './routes';\nconst app = express();\napp.use(express.json());\napp.use('/api', routes);\n";
    for (const index of [
      "import orders from './orders';\nconst router = Router();\nrouter.use(orders);\nexport default router;\n",
      "const router = require('express').Router();\nrouter.use(auth, require('./orders'));\nmodule.exports = router;\n",
      "import { ordersRouter } from './more';\nconst router = Router();\nrouter.use(cors(), ordersRouter, onError);\nexport default router;\n",
    ]) {
      const orders = "const router = Router();\nrouter.get('/orders', all);\nrouter.get('/orders/:id', one);\nexport default router;\n";
      expect([index, read({ "app.ts": app, "routes/index.ts": index, "routes/more.ts": "export { default as ordersRouter } from './orders';\n", "routes/orders.ts": orders, "web.ts": WEB })]).toEqual([index, FOUND]);
    }
  });

  test("with a handler after it has its path, and so has each of two", () => {
    const [orders, errors] = [router("router", "export default router;"), "export function errorHandler(error, req, res, next) {}\nexport default errorHandler;\n"];
    for (const use of ["app.use('/api/orders', orders, errorHandler);", "app.use('/api/orders', auth, orders, wrap(x), errorHandler);", "app.use('/api/orders', require('./routes/orders'), errorHandler);"]) {
      expect([use, read({ "app.ts": `import orders from './routes/orders';\nimport { errorHandler } from './errors';\n${use}\n`, "errors.ts": errors, "routes/orders.ts": orders, "web.ts": WEB })]).toEqual([use, FOUND]);
    }
    const two = { "app.ts": "import a from './a';\nimport b from './b';\napp.use('/api', a, b);\n", "a.ts": "const router = Router();\nrouter.get('/a', a);\nexport default router;\n", "b.ts": "const router = Router();\nrouter.get('/b', b);\nexport default router;\n" };
    expect(read(two).routes).toEqual(["GET /api/a", "GET /api/b"]);
  });

  test("gets no path of a handler that is no router, of a package, of its own file or of another", () => {
    const auth = "const router = Router();\nrouter.post('/login', login);\nexport const requireUser = (req, res, next) => next();\nexport default router;\n";
    const app = "import auth, { requireUser } from './auth';\nimport cors from 'cors';\nconst app = express();\nconst log = (req, res, next) => next();\napp.use(cors());\napp.use(log);\napp.use('/api', express.json());\napp.use('/api', log);\napp.use(requireUser);\napp.use('/admin', requireUser, admin);\napp.use('/auth', auth);\napp.get('/health', ok);\n";
    expect(read({ "app.ts": app, "auth.ts": auth }).routes).toEqual(["GET /health", "POST /auth/login"]);
    expect(read({ "main.ts": "import router from './router';\nimport { createApp } from 'vue';\ncreateApp(App).use(router).mount('#app');\napp.use(router);\n", "router.ts": "const router = createRouter({ routes });\nrouter.get('/x', x);\nexport default router;\n" }).routes).toEqual(["GET /x"]);
  });
});

describe("a router with a path of its own", () => {
  const koa = (made) => `const Router = require('@koa/router');\n${made}\nrouter.get('/', all);\nrouter.get('/:id', one);\nmodule.exports = router;\n`;
  test("has it in Koa, from its options and from prefix()", () => {
    for (const made of ["const router = new Router({ prefix: '/api/orders' });", "const router = new Router({\n  methods: [verb({ prefix: '/no' })],\n  prefix: `/api/orders`,\n});", "const router = new Router();\nrouter.prefix('/api/orders');", "const router = require('koa-router')({ prefix: \"/api/orders\" });"]) {
      expect([made, read({ "app.js": "const orders = require('./routes/orders');\napp.use(orders.routes());\n", "routes/orders.ts": koa(made), "web.ts": WEB })]).toEqual([made, FOUND]);
    }
    expect(read({ "app.js": "app.use('/api', require('./routes/orders'));\n", "routes/orders.ts": koa("const router = new Router({ prefix: '/orders' });"), "web.ts": WEB })).toEqual(FOUND);
    const two = "const a = new Router({ prefix: '/a' });\nconst b = new Router();\na.get('/x', x);\nb.get('/y', y);\na.use('/deep', b.routes(), b);\napp.get('/health', ok);\n";
    expect(read({ "app.js": two }).routes).toEqual(["GET /a/x", "GET /a/deep/y", "GET /health"]);
    expect(read({ "app.js": "module.exports = (app) => {\n  const a = new Router({ prefix: '/a' });\n  a.get('/x', x);\n  app.get('/health', ok);\n};\n" }).routes).toEqual(["GET /a/x", "GET /health"]);
  });

  test("has it in Hono, from basePath", () => {
    const orders = "app.get('/orders', all);\napp.get('/orders/:id', one);\nexport default app;\n";
    for (const code of [`const app = new Hono().basePath('/api');\n${orders}`, `const app = new Hono<Env>({ strict: false }).basePath("/api");\n${orders}`, "export default new Hono().basePath('/api').get('/orders', all).get('/orders/:id', one);\n", "const app = new Hono().basePath('/api').get('/orders', all).get('/orders/:id', one);\nexport default app;\n", "const app = new Hono();\napp.basePath('/api').get('/orders', all).get('/orders/:id', one);\nexport default app;\n"]) {
      expect([code, read({ "routes/orders.ts": code, "web.ts": WEB })]).toEqual([code, FOUND]);
    }
    expect(read({ "app.ts": "import orders from './routes/orders';\nconst app = new Hono().basePath('/api');\napp.route('/orders', orders);\n", "routes/orders.ts": "const orders = new Hono();\norders.get('/', all);\norders.get('/:id', one);\nexport default orders;\n", "web.ts": WEB })).toEqual(FOUND);
  });

  test("has it in Fastify, from where it is registered, also when it is required there", () => {
    const orders = "module.exports = async function (fastify) {\n  fastify.get('/', all);\n  fastify.get('/:id', one);\n};\n";
    for (const registered of ["require('./routes/orders')", "import('./routes/orders')", "require('./routes/orders').default", "orders"]) {
      const app = `const orders = require('./routes/orders');\nfastify.register(${registered}, { logLevel: 'warn', prefix: '/api/orders' });\n`;
      expect([app, read({ "app.js": app, "routes/orders.ts": orders, "web.ts": WEB })]).toEqual([app, FOUND]);
    }
  });
});

test("a router made by what is required at once keeps its path", () => {
  for (const made of ["require('express-promise-router')()", 'require("express")()', "require('koa-router')({ strict: true })", "require('@acme/web')()", "require('../lib/routes')(db)"]) {
    const orders = router("router", "module.exports = router;").replace("Router()", made);
    expect([made, read({ "app.js": "app.use('/api/orders', require('./routes/orders'));", "routes/orders.ts": orders, "lib/routes.js": "module.exports = (db) => make(db);\n", "web.ts": WEB })]).toEqual([made, FOUND]);
  }
  const both = "const orders = require('express-promise-router')();\nconst admin = require('express-promise-router')();\norders.get('/', all);\nadmin.get('/', all);\nmodule.exports = { orders, admin };\n";
  expect(read({ "app.js": "const { orders, admin } = require('./both');\napp.use('/orders', orders);\napp.use('/admin', admin);", "both.js": both }).routes).toEqual(["GET /orders", "GET /admin"]);
});

test("a router made by a file that is required and called at once has the path it is mounted at", () => {
  const app = "const orders = require('./routes/orders')(db);\napp.use('/api/orders', orders);";
  expect(read({ "app.ts": app, "routes/orders.ts": "module.exports = (db) => {\n  const router = Router();\n  router.get('/', all);\n  router.get('/:id', one);\n  return router;\n};\n", "web.ts": WEB })).toEqual(FOUND);
  const passed = { "app.ts": "import { orders } from './routes';\napp.use('/api/orders', orders);", "routes/index.ts": "const orders = require('./orders')(db);\nmodule.exports = { orders };\n" };
  expect(read({ ...passed, "routes/orders.ts": "module.exports = (db) => {\n  router.get('/', all);\n  router.get('/:id', one);\n};\n", "web.ts": WEB })).toEqual(FOUND);
});

describe("a blueprint in Flask", () => {
  const at = (own, given, more = {}) => read({
    "app/__init__.py": `from flask import Flask\ndef create_app():\n    app = Flask(__name__)\n    from .orders import bp as orders_bp\n    app.register_blueprint(orders_bp${given})\n    return app\n`,
    "app/orders.py": `from flask import Blueprint\nbp = Blueprint('orders', __name__${own})\n@bp.route('/<int:id>')\ndef one(id): ...\n`,
    ...more,
  }).routes;

  test("has the path it is registered at instead of its own, which it keeps without one", () => {
    expect(at(", url_prefix='/orders'", ", url_prefix='/api/v1/orders'")).toEqual(["GET /api/v1/orders/:id"]);
    expect(at(", url_prefix='/orders'", "")).toEqual(["GET /orders/:id"]);
    expect(at("", ", url_prefix='/orders'")).toEqual(["GET /orders/:id"]);
    expect(at(", url_prefix='/orders'", ", url_prefix='/'")).toEqual(["GET /:id"]);
    expect(at(", url_prefix='/orders'", ", url_prefix=''")).toEqual(["GET /:id"]);
    expect(at(", url_prefix='/orders'", ", name='shop'")).toEqual(["GET /orders/:id"]);
  });

  test("gives its path to the routes other files put on it, from Blueprint() and from register_blueprint()", () => {
    const app = (own, given) => ({
      "app/__init__.py": `def create_app():\n    app = Flask(__name__)\n    from app.orders import bp as orders_bp\n    app.register_blueprint(orders_bp${given})\n    from .auth import auth as auth_blueprint\n    app.register_blueprint(auth_blueprint, url_prefix='/auth')\n    return app\n`,
      "app/orders/__init__.py": `from flask import Blueprint\nbp = Blueprint('orders', __name__${own})\nfrom app.orders import routes\n`,
      "app/auth/__init__.py": "from flask import Blueprint\nauth = Blueprint('auth', __name__)\nfrom . import views, tokens\n",
      "app/auth/views.py": "from flask import request\nfrom . import auth\nfrom .. import db\n@auth.route('/login', methods=['POST'])\ndef login(): ...\n",
      "app/auth/tokens.py": "from app.auth import auth as tokens\n@tokens.route('/token')\ndef token(): ...\n",
      "web.js": "fetch('/api/orders/');\nfetch(`/api/orders/${id}`);\nfetch('/auth/login', { method: 'POST' });\n",
    });
    const views = (from, on) => `${from}\n@${on}.route('/')\ndef index(): ...\n@${on}.route('/<int:id>')\ndef one(id): ...\n`;
    for (const [own, given] of [[", url_prefix='/api/orders'", ""], ["", ", url_prefix='/api/orders'"], [", url_prefix='/orders'", ", url_prefix='/api/orders'"]]) {
      for (const routes of [views("from app.orders import bp", "bp"), views("from . import bp", "bp"), views("from app.orders import bp as orders", "orders")]) {
        expect([own, given, routes, read({ ...app(own, given), "app/orders/routes.py": routes })]).toEqual([own, given, routes, {
          routes: ["POST /auth/login", "GET /auth/token", "GET /api/orders", "GET /api/orders/:id"],
          http: ["web.js > app/orders/routes.py GET /api/orders, GET /api/orders/:id", "web.js > app/auth/views.py POST /auth/login"],
        }]);
      }
    }
  });

  test("does the same for a FastAPI router, beside one the file makes itself", () => {
    expect(read({ "main.py": "from api import orders\nfrom base import router\napp = FastAPI()\napp.include_router(router, prefix='/v1')\n", "base.py": "router = APIRouter(prefix='/shop')\n", "api/orders.py": "from base import router\nother = APIRouter()\n@router.get('/{id}')\ndef one(id): ...\n@other.get('/more')\ndef more(): ...\n" }).routes).toEqual(["GET /v1/shop/:id", "GET /more"]);
  });

  test("has the path of the blueprint it is registered on before that", () => {
    const api = (given, more = "") => read({
      "app.py": `from api import api\napp = Flask(__name__)\napp.register_blueprint(api${more})\n`,
      "api.py": `from orders import bp\napi = Blueprint('api', __name__, url_prefix='/api')\napi.register_blueprint(bp${given})\n`,
      "orders.py": "bp = Blueprint('orders', __name__, url_prefix='/orders')\n@bp.route('/<int:id>')\ndef one(id): ...\n",
    }).routes;
    expect([api(""), api(", url_prefix='/shop'"), api("", ", url_prefix='/v2'")]).toEqual([["GET /api/orders/:id"], ["GET /api/shop/:id"], ["GET /v2/orders/:id"]]);
  });
});

describe("a router that is not mounted by its name alone", () => {
  const LISTS = ".get('/', all);\n";
  test("has its path in Koa from routes(), with allowedMethods() after it, on a router with a path of its own", () => {
    for (const orders of ["orders.routes(), orders.allowedMethods()", "orders.middleware()", "require('./routes/orders').routes(), limit()"]) {
      const app = `const orders = require('./routes/orders');\nconst api = new Router({ prefix: '/api' });\napi.use('/orders', ${orders});\napp.use(api.routes()).use(api.allowedMethods());\n`;
      expect([orders, read({ "app.js": app, "routes/orders.ts": router("orders", "module.exports = orders;"), "web.ts": WEB })]).toEqual([orders, FOUND]);
    }
    const bare = "const orders = require('./orders');\nconst api = new Router({ prefix: '/api' });\napi.use(orders.routes());\n";
    expect(read({ "app.js": bare, "orders.js": `const orders = new Router({ prefix: '/orders' });\norders${LISTS}module.exports = orders;\n` }).routes).toEqual(["GET /api/orders"]);
  });

  test("has its path from a call to the function that gives it", () => {
    const body = "{\n  const router = Router();\n  router.get('/', all);\n  router.get('/:id', one);\n  return router;\n}";
    const cases = [
      ["const ordersRouter = require('./routes/orders');", `module.exports = (db) => ${body};\n`],
      ["const { ordersRouter } = require('./routes/orders');", `function ordersRouter(db) ${body}\nmodule.exports = { ordersRouter };\n`],
      ["import ordersRouter from './routes/orders';", `const log = (x) => { print(x); };\nexport default function make(db: Db): Router ${body}\n`],
      ["import { ordersRouter } from './routes/orders';", `export const ordersRouter = (db: Db): Router => ${body};\n`],
      ["import { ordersRouter } from './routes';", `export async function ordersRouter({ db }) ${body}\n`],
      ["import { ordersRouter } from './routes/orders';", "export const ordersRouter = (db) => Router().get('/', all).get('/:id', one);\n"],
      ["import { ordersRouter } from './routes/orders';", "export function ordersRouter(db) {\n  return new Hono().get('/', all).get('/:id', one);\n}\n"],
    ];
    for (const [imported, orders] of cases) {
      const found = read({ "app.ts": `${imported}\napp.use('/api/orders', auth('admin'), ordersRouter({ db: open(1) }), onError);\n`, "routes/index.ts": "export * from './orders';\n", "routes/orders.ts": orders, "web.ts": WEB });
      expect([orders, found]).toEqual([orders, FOUND]);
    }
    expect(read({ "app.js": `const app = express();\nfunction orders() ${body}\napp.use('/api/orders', orders());\napp.get('/health', ok);\n` }).routes).toEqual(["GET /api/orders", "GET /api/orders/:id", "GET /health"]);
    expect(read({ "app.js": "app.use('/api/orders', require('./routes/orders')(db));\n", "routes/orders.ts": `module.exports = (db) => ${body};\n`, "web.ts": WEB })).toEqual(FOUND);
  });

  test("gets no path from a call to a function that gives none", () => {
    const auth = `const router = Router();\nrouter.post('/login', login);\nexport const allow = (role) => (req, res, next) => next();\nexport default router;\n`;
    expect(read({ "app.ts": "import auth, { allow } from './auth';\nimport cors from 'cors';\nimport orders from './orders';\napp.use('/auth', auth);\napp.use('/admin', allow('admin'));\napp.use('/orders', cors(), allow('user'), orders);\n", "auth.ts": auth, "orders.ts": `const orders = Router();\norders${LISTS}export default orders;\n` }).routes).toEqual(["POST /auth/login", "GET /orders"]);
  });

  test("has the base path of its chain in Hono", () => {
    const orders = "const orders = new Hono();\norders.get('/', all);\norders.get('/:id', one);\nexport default orders;\n";
    for (const app of ["const app = new Hono();\napp.basePath('/api').route('/orders', orders);\n", "const app = new Hono().basePath('/api').route('/orders', orders);\n", "export default new Hono().basePath('/api').route('/orders', orders);\n"]) {
      expect([app, read({ "app.ts": `import orders from './routes/orders';\n${app}`, "routes/orders.ts": orders, "web.ts": WEB })]).toEqual([app, FOUND]);
    }
  });
});

describe("a plugin written in place in Fastify", () => {
  test("has the path it is registered with, whatever it calls its router", () => {
    for (const [name, plugin] of [["api", "async (api) =>"], ["api", "async (api: FastifyInstance, options): Promise<void> =>"], ["one", "one =>"], ["fastify", "async function (fastify, options)"], ["app", "function routes(app, options, done)"]]) {
      const app = `const app = Fastify();\napp.register(${plugin} {\n  ${name}.addHook('onRequest', check);\n  ${name}.get('/orders', { schema: { prefix: '/no' } }, all);\n}, { logLevel: 'warn', prefix: '/api' });\napp.get('/health', ok);\n`;
      expect([plugin, read({ "app.ts": app }).routes]).toEqual([plugin, ["GET /api/orders", "GET /health"]]);
    }
  });

  test("goes under the one around it, and so does what it registers", () => {
    const api = "  fastify.register(async (fastify) => {\n    fastify.get('/me', me);\n    fastify.register(orders, { prefix: '/orders' });\n  });\n  fastify.register(async (admin) => { admin.get('/users', users); }, { prefix: '/admin' });\n";
    const orders = "module.exports = async (fastify) => {\n  fastify.get('/', all);\n};\n";
    const app = `const orders = require('./orders');\nconst fastify = require('fastify')();\nfastify.register(async (fastify) => {\n${api}}, { prefix: '/api' });\nfastify.get('/health', ok);\n`;
    expect(read({ "app.js": app, "orders.js": orders }).routes).toEqual(["GET /api/me", "GET /api/admin/users", "GET /health", "GET /api/orders"]);
    expect(read({ "app.js": "app.register(require('./api'), { prefix: '/api' });\n", "api.js": `const orders = require('./orders');\nmodule.exports = async (fastify) => {\n${api}};\n`, "orders.js": orders }).routes).toEqual(["GET /api/me", "GET /api/admin/users", "GET /api/orders"]);
  });

  test("leaves the same name outside it alone", () => {
    const found = extract("app.ts", "server.register(async (api) => { api.get('/orders', all); }, { prefix: '/v1' });\ncontainer.register((cache) => { cache.get('/key'); });\napi.get('/ports', done);\n");
    expect(found.routes.map((one) => one.p)).toEqual(["/orders"]);
  });
});

describe("a router passed on by an index file", () => {
  const app = "import { ordersRouter } from './routes';\napp.use('/api/orders', ordersRouter);";
  test("has the path the index file is mounted with", () => {
    const cases = [
      ["export { ordersRouter } from './orders';", router("ordersRouter", "export { ordersRouter };")],
      ["export { default as ordersRouter } from './orders';", router("router", "export default router;")],
      ["export * from './users';\nexport * from './orders';", router("ordersRouter", "export { ordersRouter };")],
      ["import orders from './orders';\nexport { orders as ordersRouter };", router("router", "export default router;")],
      ["module.exports = { users: require('./users'), ordersRouter: require('./orders') };", router("router", "module.exports = router;")],
      ["exports.ordersRouter = require('./orders').router;", router("router", "module.exports = { router };")],
    ];
    for (const [index, orders] of cases) expect([index, read({ "app.ts": app, "routes/index.ts": index, "routes/orders.ts": orders, "routes/users.ts": "export const users = 1;\n", "web.ts": WEB })]).toEqual([index, FOUND]);
  });

  test("has it in Python too, through an __init__.py", () => {
    const { routes } = read({
      "app/main.py": "from app.routers import orders_router\napp.include_router(orders_router, prefix='/orders')\n",
      "app/routers/__init__.py": "from .orders import router as orders_router\n",
      "app/routers/orders.py": "router = APIRouter()\n@router.get('/{id}')\ndef one(id): ...\n",
    });
    expect(routes).toEqual(["GET /orders/:id"]);
  });

  test("ends where two files pass it to each other", () => {
    expect(read({ "app.ts": app, "routes/index.ts": "export * from './more';\nexport { ordersRouter } from './more';\n", "routes/more.ts": "export * from './index';\nexport { ordersRouter } from './index';\nrouter.get('/x', x);\n" }).routes).toHaveLength(1);
  });
});

describe("a router mounted at two paths", () => {
  test("answers at both, and a request to either draws its line", () => {
    const orders = router("orders", "export default orders;").replace("orders.get('/:id', one);\n", "");
    const { routes, http } = read({ "app.ts": "import orders from './routes/orders';\nimport web from './routes/orders';\napp.use('/api/v1/orders', orders);\napp.use('/api/v2/orders', web);\napp.use('/api/v1/orders', orders);\n", "routes/orders.ts": orders, "web.ts": "fetch('/api/v1/orders');\n", "mobile.ts": "fetch('/api/v2/orders');\n" });
    expect(routes).toEqual(["GET /api/v1/orders", "GET /api/v2/orders"]);
    expect(http).toEqual(["web.ts > routes/orders.ts GET /api/v1/orders", "mobile.ts > routes/orders.ts GET /api/v2/orders"]);
  });

  test("counts where the app mounts it before where a test does", () => {
    const orders = router("orders", "export default orders;");
    const inTest = "import orders from '../routes/orders';\nconst app = express();\napp.use('/', orders);\napp.use('/orders', orders);\ntest('lists', () => {});\n";
    expect(read({ "app.ts": "import orders from './routes/orders';\napp.use('/api/orders', orders);\n", "tests/orders.test.ts": inTest, "routes/orders.ts": orders }).routes).toEqual(["GET /api/orders", "GET /api/orders/:id"]);
    expect(read({ "tests/orders.test.ts": inTest.replace("app.use('/', orders);\n", ""), "routes/orders.ts": orders }).routes).toEqual(["GET /orders", "GET /orders/:id"]);
  });
});

describe("two routers in one file", () => {
  test("have each their own path in FastAPI, with their own prefix", () => {
    const { routes, http } = read({
      "app/main.py": "from app.routers import orders\napp.include_router(orders.router, prefix=\"/orders\")\napp.include_router(orders.admin, prefix=\"/admin\")\n",
      "app/routers/orders.py": "router = APIRouter()\nadmin = APIRouter(tags=['a'], prefix='/v1')\n@router.get('/open')\ndef open(): ...\n@admin.get('/refunds')\ndef refunds(): ...\n",
      "web.ts": "axios.get('/orders/open');\naxios.get('/admin/v1/refunds');\n",
    });
    expect(routes).toEqual(["GET /orders/open", "GET /admin/v1/refunds"]);
    expect(http).toEqual(["web.ts > app/routers/orders.py GET /orders/open, GET /admin/v1/refunds"]);
  });

  test("have each their own path in Express", () => {
    const orders = "const open = Router();\nconst admin = Router();\nopen.get('/all', all);\nadmin.route('/refunds').get(refunds);\nmodule.exports = { open, secret: admin };\n";
    expect(read({ "app.js": "const { open, secret } = require('./orders');\napp.use('/orders', open);\napp.use('/admin', secret);\n", "orders.js": orders }).routes).toEqual(["GET /orders/all", "GET /admin/refunds"]);
    expect(read({ "app.js": "const orders = require('./orders');\napp.use('/orders', orders.open);\napp.use('/admin', orders.secret);\n", "orders.js": orders }).routes).toEqual(["GET /orders/all", "GET /admin/refunds"]);
  });

  test("have the path of the one they are mounted on, in the same file and in the next", () => {
    const api = "import orders from './orders';\nconst app = express();\nconst api = Router();\napp.get('/health', ok);\napi.get('/me', me);\napi.use('/orders', orders);\napp.use('/api', api);\n";
    expect(read({ "app.ts": api, "orders.ts": router("orders", "export default orders;") }).routes).toEqual(["GET /health", "GET /api/me", "GET /api/orders", "GET /api/orders/:id"]);
    expect(read({ "main.py": "from orders import router as orders\napp = FastAPI()\napi = APIRouter(prefix='/api')\napi.include_router(orders, prefix='/orders')\napp.include_router(api)\n@app.get('/health')\ndef ok(): ...\n@api.get('/me')\ndef me(): ...\n", "orders.py": "router = APIRouter()\n@router.get('/{id}')\ndef one(): ...\n" }).routes).toEqual(["GET /health", "GET /api/me", "GET /api/orders/:id"]);
  });

  test("of one name, each made in its own test, are not taken for each other", () => {
    expect(read({ "test_app.py": "def test_a():\n  app = Flask()\n  bp = Blueprint('a', url_prefix='/a')\n  @bp.route('/x')\n  def x(): ...\n  app.register_blueprint(bp)\ndef test_b():\n  app = Flask()\n  bp = Blueprint('b')\n  @bp.route('/y')\n  def y(): ...\n  app.register_blueprint(bp, url_prefix='/b')\n" }).routes).toEqual(["GET /a/x", "GET /b/y"]);
    expect(read({ "app.test.js": "it('a', () => {\n  const app = express();\n  const api = Router();\n  api.get('/x', x);\n  app.use('/a', api);\n});\nit('b', () => {\n  const app = express();\n  const api = Router();\n  api.get('/y', y);\n  app.use('/b', api);\n});\n" }).routes).toEqual(["GET /a/x", "GET /b/y"]);
  });

  test("have both paths when it cannot be told which one is mounted", () => {
    const orders = "const open = Router();\nconst admin = Router();\nopen.get('/all', all);\nadmin.get('/refunds', refunds);\nexport default both(open, admin);\n";
    expect(read({ "app.js": "import orders from './orders';\napp.use('/orders', orders);\n", "orders.js": orders }).routes).toEqual(["GET /orders/all", "GET /orders/refunds"]);
  });
});
