import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";
import { psr4Of } from "../draw/resolve/php.js";
import { scan } from "../draw/scan.js";

function linked(sources, configs) {
  const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
  const { routes, links, files: read } = connect(files, resolverFor(files, configs));
  return {
    routes: routes.map((route) => `${route.m} ${route.p}`),
    http: links.filter((link) => link.k === "http").map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`),
    imports: links.filter((link) => link.k === "import").map((link) => `${link.a} > ${link.b}`),
    packages: Object.fromEntries(read.map((file) => [file.path, file.packages])),
  };
}

const leads = (code, from, others) => {
  const { imports, packages } = linked({ ...Object.fromEntries(others.map((path) => [path, ""])), [from]: `${code}\n` });
  return { to: imports.map((line) => line.split(" > ")[1]), packages: packages[from] };
};

describe("Python's imports", () => {
  test("lead to a module by the full name of its package, as by its relative one", () => {
    for (const inits of [[], ["app/__init__.py", "app/routers/__init__.py"]]) {
      const others = ["app/models.py", "app/routers/orders.py", ...inits];
      for (const [code, to] of [["from app import models", "app/models.py"], ["from . import models", "app/models.py"], ["from app.routers import orders", "app/routers/orders.py"], ["from .routers import orders", "app/routers/orders.py"]]) {
        expect([code, leads(code, "app/main.py", others)]).toEqual([code, { to: [to], packages: [] }]);
      }
    }
  });

  test("lead to the package itself for a name in it that is no module", () => {
    const others = ["app/__init__.py", "app/models.py", "tests/__init__.py"];
    expect(leads("from app import create_app", "manage.py", others)).toEqual({ to: ["app/__init__.py"], packages: [] });
    expect(leads("import app", "tests/test_app.py", others)).toEqual({ to: ["app/__init__.py"], packages: [] });
    for (const code of ["from app import create_app, models", "from . import create_app, models"]) expect(leads(code, "app/main.py", others).to.sort()).toEqual(["app/__init__.py", "app/models.py"]);
  });

  test("stay within their own service when another has a file of the same name", () => {
    const services = ["services/billing/app/__init__.py", "services/billing/app/models.py", "services/orders/app/__init__.py", "services/orders/app/models.py"];
    expect(leads("from app.models import Order", "services/orders/app/main.py", services).to).toEqual(["services/orders/app/models.py"]);
    expect(leads("from app.models import Order", "services/orders/tests/test_models.py", services).to).toEqual(["services/orders/app/models.py"]);
    expect(leads("from app import models", "services/orders/app/main.py", services).to).toEqual(["services/orders/app/models.py"]);
    expect(leads("from utils import x", "lambdas/ship/handler.py", ["lambdas/pay/utils.py", "lambdas/ship/utils.py"]).to).toEqual(["lambdas/ship/utils.py"]);
    expect(leads("from .models import Order", "app/main.py", ["admin/app/models.py", "app/models.py"]).to).toEqual(["app/models.py"]);
    expect(leads("from .models import Order", "app/main.py", ["admin/app/models.py"])).toEqual({ to: [], packages: [] });
  });

  test("by a bare name lead to a file at the top of the repository, also when it has an __init__.py", () => {
    const sources = { "main.py": "from db import connect\nimport models\n", "db.py": "import models\n", "models.py": "", "tests/test_main.py": "from main import app\n" };
    for (const more of [{}, { "__init__.py": "" }, { "__init__.py": "from .main import app\n" }]) {
      const { imports, packages } = linked({ ...sources, ...more });
      for (const line of ["main.py > db.py", "main.py > models.py", "db.py > models.py", "tests/test_main.py > main.py"]) expect(imports).toContain(line);
      expect(Object.values(packages).flat()).toEqual([]);
    }
  });

  test("by a bare name lead to a file beside it in a folder with an __init__.py that nothing imports as a package", () => {
    const scripts = { "backend/__init__.py": "", "backend/main.py": "from db import connect\nimport models\n", "backend/db.py": "import models\n", "backend/models.py": "" };
    const lines = ["backend/main.py > backend/db.py", "backend/main.py > backend/models.py", "backend/db.py > backend/models.py"];
    expect(linked(scripts)).toMatchObject({ imports: lines, packages: { "backend/main.py": [], "backend/db.py": [] } });
    const uses = { "in the folder itself": ["backend/api.py", "from .db import connect"], "from outside it": ["tests/test_main.py", "from backend.main import app"], "by its own name": ["run.py", "import backend"], "from its parent": ["run.py", "from . import backend"] };
    for (const [name, [path, code]] of Object.entries(uses)) {
      const { packages } = linked({ ...scripts, [path]: `${code}\n` });
      expect([name, packages["backend/main.py"]]).toEqual([name, ["db", "models"]]);
    }
  });

  test("by a bare name lead to no file beside it in a folder without an __init__.py that is imported as a package", () => {
    const { imports, packages } = linked({
      "app/main.py": "import logging\nfrom app.core.logging import setup\nfrom app.core.config import settings\n",
      "app/core/logging.py": "import logging\ndef setup(): ...\n",
      "app/core/config.py": "import logging\nimport secrets\n",
      "app/core/email.py": "import smtplib\n",
      "app/core/mailer.py": "from email.message import EmailMessage\n",
      "app/clients/redis.py": "import redis\n",
      "app/clients/cache.py": "import redis\nfrom app.clients.redis import client\n",
    });
    expect(imports).toEqual(["app/main.py > app/core/logging.py", "app/main.py > app/core/config.py", "app/clients/cache.py > app/clients/redis.py"]);
    expect(packages).toMatchObject({ "app/core/config.py": [], "app/core/mailer.py": [], "app/clients/cache.py": ["redis"], "app/clients/redis.py": ["redis"] });
  });

  test("by a bare name still lead to a script beside it, also one a test or another service imports by its folder", () => {
    const scripts = { "src/main.py": "import config\n", "src/config.py": "", "run/start.py": "import helpers\n", "run/helpers.py": "" };
    const lines = ["src/main.py > src/config.py", "run/start.py > run/helpers.py"];
    for (const more of [{}, { "tests/test_config.py": "from src.config import port\n" }, { "src/main_test.py": "from src.config import port\ndef test_port(): ...\n" }]) expect(linked({ ...scripts, ...more }).imports).toEqual(expect.arrayContaining(lines));
    const services = { "pay/utils/main.py": "import dates\n", "pay/utils/dates.py": "", "ship/main.py": "from utils.dates import day\n", "ship/utils/dates.py": "" };
    expect(linked(services).imports).toEqual(["pay/utils/main.py > pay/utils/dates.py", "ship/main.py > ship/utils/dates.py"]);
  });

  test("by a bare name lead to a script beside it, also when another file takes one of them by its full name", () => {
    const scripts = { "src/data.py": "", "src/model.py": "", "src/train.py": "from data import load\nfrom model import Net\n" };
    expect(linked({ ...scripts, "app.py": "from src.model import Net\n" })).toMatchObject({ imports: ["src/train.py > src/data.py", "src/train.py > src/model.py", "app.py > src/model.py"], packages: { "src/train.py": [] } });
    const jobs = { "ship/handler.py": "import rates\nimport stripe\nimport platform\n", "ship/rates.py": "", "ship/stripe.py": "", "ship/platform.py": "", "scripts/setup.py": "from ship.handler import run\nfrom ship import stripe, platform\n" };
    const outside = linked({ ...jobs, "scripts/pay.py": "import stripe\n" });
    expect(outside.imports.filter((line) => line.startsWith("ship/"))).toEqual(["ship/handler.py > ship/rates.py"]);
    expect(outside.packages).toMatchObject({ "ship/handler.py": ["stripe"], "scripts/pay.py": ["stripe"] });
    expect(linked({ ...jobs, "pay/main.py": "import stripe\n", "pay/stripe.py": "" }).imports).toContain("ship/handler.py > ship/stripe.py");
  });

  test("by a bare name count in and below the folder of that file only, so no file hides a package", () => {
    expect(leads("import redis", "app/jobs.py", ["app/clients/redis.py"])).toEqual({ to: [], packages: ["redis"] });
    expect(leads("import redis", "app/clients/redis.py", [])).toEqual({ to: [], packages: ["redis"] });
    expect(leads("from app.jobs import run", "app/jobs.py", [])).toEqual({ to: [], packages: [] });
    expect(leads("from alembic import op", "app/alembic/versions/first.py", ["app/__init__.py", "app/alembic/env.py"])).toEqual({ to: [], packages: ["alembic"] });
    expect(leads("import helpers", "scripts/run.py", ["scripts/helpers.py"]).to).toEqual(["scripts/helpers.py"]);
    expect(leads("import config", "jobs/nightly/run.py", ["config.py"]).to).toEqual(["config.py"]);
    expect(leads("import shop", "tests/test_shop.py", ["src/shop.py"]).to).toEqual(["src/shop.py"]);
  });

  test("go on below a backslash at the end of a line", () => {
    const { imports } = linked({ "app/__init__.py": "", "app/mail.py": "", "app/tides.py": "", "app/ports.py": "", "app/main.py": "from app import mail, \\\n    tides\nfrom app \\\r\n  import ports\n", "run.py": "import app.mail, \\\n  app.tides as tides\n" });
    expect(imports).toEqual(["app/main.py > app/mail.py", "app/main.py > app/tides.py", "app/main.py > app/ports.py", "run.py > app/mail.py", "run.py > app/tides.py"]);
  });
});

describe("Python's routes", () => {
  const ROUTER = (name, id) => `from fastapi import APIRouter\nrouter = APIRouter()\n\n@router.get("/{${id}}")\ndef one(${id}): ...\n`;

  test("get the path of their own router when several are imported on one line", () => {
    for (const from of [".routers", "app.routers"]) {
      const { routes, http } = linked({
        "app/__init__.py": "", "app/routers/__init__.py": "",
        "app/main.py": `from ${from} import orders, users\napp.include_router(orders.router, prefix="/orders")\napp.include_router(users.router, prefix="/users")\n`,
        "app/routers/orders.py": ROUTER("orders", "order_id"), "app/routers/users.py": ROUTER("users", "user_id"),
        "web/client.ts": "fetch(`/orders/${id}`);\nfetch(`/users/${id}`);\n",
      });
      expect(routes).toEqual(["GET /orders/:order_id", "GET /users/:user_id"]);
      expect(http).toEqual(["web/client.ts > app/routers/orders.py GET /orders/:order_id", "web/client.ts > app/routers/users.py GET /users/:user_id"]);
    }
  });

  test("get the path of a router that is imported after a backslash", () => {
    expect(linked({ "main.py": "from routers import orders, \\\n    users\napp.include_router(orders.router, prefix='/orders')\napp.include_router(users.router, prefix='/users')\n", "routers/orders.py": ROUTER("orders", "id"), "routers/users.py": ROUTER("users", "id") }).routes).toEqual(["GET /orders/:id", "GET /users/:id"]);
  });

  test("get the path of a router taken from a module after a plain import", () => {
    const more = { "routers/orders.py": ROUTER("orders", "id"), "orders.py": ROUTER("orders", "id") };
    const at = (imported, router, path) => linked({ [path]: more[path], "main.py": `import logging, ${imported}\napp = FastAPI()\napp.include_router(${router}, prefix='/orders')\n@app.get('/health')\ndef ok(): ...\n` }).routes.sort();
    for (const given of [["orders", "orders.router", "orders.py"], ["orders as shop", "shop.router", "orders.py"], ["routers.orders", "routers.orders.router", "routers/orders.py"], ["routers.orders as shop", "shop.router", "routers/orders.py"], ["routers, routers.orders", "routers.orders.router", "routers/orders.py"]]) expect([given, at(...given)]).toEqual([given, ["GET /health", "GET /orders/:id"]]);
    expect(linked({ "app.py": "import auth\napp = Flask(__name__)\napp.register_blueprint(auth.bp, url_prefix='/auth')\n", "auth.py": "bp = Blueprint('auth', __name__)\n@bp.route('/login')\ndef login(): ...\n" }).routes).toEqual(["GET /auth/login"]);
  });

  test("at the router's own path are read", () => {
    const { routes, http } = linked({ "orders.py": "router = APIRouter(prefix='/orders')\n@router.get('')\ndef all(): ...\n@router.post(\"\", status_code=201)\ndef add(): ...\n", "web.ts": "axios.get('/orders');\naxios.post('/orders');\n" });
    expect(routes).toEqual(["GET /orders", "POST /orders"]);
    expect(http).toEqual(["web.ts > orders.py GET /orders, POST /orders"]);
  });

  test("answer every method they list, in Flask and in Symfony", () => {
    const web = "axios.post('/login');\n";
    for (const listed of ["['GET', 'POST']", "('GET', 'POST')", "[\n  \"GET\",\n  \"POST\",\n]"]) expect(linked({ "app.py": `@app.route('/login', methods=${listed})\ndef login(): ...\n`, "web.ts": web })).toMatchObject({ routes: ["GET /login", "POST /login"], http: ["web.ts > app.py POST /login"] });
    expect(linked({ "src/Login.php": "<?php\nfinal class Login {\n  #[Route('/login', name: 'login', methods: ['GET', 'POST'])]\n  public function login() {}\n}\n", "web.ts": web })).toMatchObject({ routes: ["GET /login", "POST /login"], http: ["web.ts > src/Login.php POST /login"] });
    expect(linked({ "app.py": "@app.route('/')\ndef home(): ...\n" }).routes).toEqual(["GET /"]);
  });
});

test("PHP's grouped uses are an import each, also renamed and over several lines", () => {
  const psr4 = psr4Of('{"autoload": {"psr-4": {"App\\\\": "src/"}}}', "");
  const classes = { "src/Entity/Order.php": "<?php\nclass Order {}\n", "src/Entity/User.php": "<?php\nclass User {}\n", "src/Entity/Shop/Item.php": "<?php\nclass Item {}\n" };
  const usedBy = (use) => linked({ ...classes, "src/Page.php": `<?php\n${use}\nclass Page {}\n` }, { psr4 });
  expect(usedBy("use App\\Entity\\{Order, User};").imports).toEqual(["src/Page.php > src/Entity/Order.php", "src/Page.php > src/Entity/User.php"]);
  expect(usedBy("use App\\Entity\\{\n    Order as Purchase, // what was bought\n    Shop\\Item,\n    User,\n};").imports.sort()).toEqual(["src/Page.php > src/Entity/Order.php", "src/Page.php > src/Entity/Shop/Item.php", "src/Page.php > src/Entity/User.php"]);
  expect(usedBy("use Stripe\\{StripeClient, Webhook};").packages["src/Page.php"]).toEqual(["Stripe"]);
});

describe("a byte order mark at the start of a file", () => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-mark-")));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  const read = async (name, sources, mark) => {
    for (const [path, text] of Object.entries(sources)) {
      mkdirSync(join(work, name, path, ".."), { recursive: true });
      writeFileSync(join(work, name, path), `${mark}${text}`);
    }
    const { links, files } = await scan(join(work, name));
    return { links: links.map((link) => `${link.a} > ${link.b}`), packages: files.flatMap((file) => file.packages) };
  };

  test("makes no difference to the lines of C# files or to the paths of a tsconfig.json", async () => {
    const csharp = {
      "Api/Orders.cs": "namespace Shop.Api;\npublic class Orders { public Order One(Totals totals) => totals.Of(1); }\n",
      "Models/Order.cs": "namespace Shop.Models;\npublic record Order(int Id);\n",
      "Models/Totals.cs": "using Shop.Models;\nnamespace Shop.Models.Sums;\npublic class Totals { public Order Of(int id) => new Order(id); }\n",
      "Api/Page.cs": "using Shop.Models;\npublic class Page { public Order Shown; }\n",
    };
    const typed = { "tsconfig.json": '{ "compilerOptions": { "paths": { "@shop/*": ["./src/*"] } } }', "src/order.ts": "export const order = 1;\n", "page.ts": 'import { order } from "@shop/order";\n' };
    for (const [name, sources] of [["csharp", csharp], ["typed", typed]]) {
      const without = await read(`${name}-plain`, sources, "");
      expect(without.links.length).toBeGreaterThan(0);
      expect(await read(`${name}-marked`, sources, "\uFEFF")).toEqual(without);
    }
  });
});
