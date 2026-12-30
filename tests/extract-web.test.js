import { describe, expect, test } from "bun:test";
import { extract } from "../draw/extract.js";

describe("extract", () => {
  test("reads a TypeScript file's imports, exports, routes and requests", () => {
    const found = extract("api/src/orders.ts", [
      "/** Orders: checkout and history. */",
      'import Stripe from "stripe";',
      'import { pay, type Receipt as R } from "./pay";',
      'export * from "./types";',
      'const db = require("../db");',
      "export async function listOrders() {}",
      'router.post("/orders/:id/refund", refund);',
      "await fetch(`${API}/stock/${id}`, { method: 'PUT' });",
      'axios.get("https://api.shippo.com/v1/labels");',
    ].join("\n"));
    expect(found.lang).toBe("js");
    expect(found.doc).toBe("Orders: checkout and history.");
    expect(found.imports).toEqual([{ spec: "stripe", names: ["Stripe"] }, { spec: "./pay", names: ["pay", "Receipt"] }, { spec: "./types", names: [] }, { spec: "../db", names: ["db"] }]);
    expect(found.defs).toEqual(["listOrders"]);
    expect(found.routes).toEqual([{ m: "POST", p: "/orders/:id/refund", line: 7 }]);
    expect(found.requests).toEqual([{ m: "PUT", host: null, path: "/stock/:p", line: 8 }, { m: "GET", host: "api.shippo.com", path: "/v1/labels", line: 9 }]);
  });

  test("turns a Next.js route file into its endpoints", () => {
    const found = extract("web/app/(shop)/api/orders/[id]/route.ts", "export async function GET() {}\nexport const DELETE = handler;\n");
    expect(found.routes.map((route) => `${route.m} ${route.p}`)).toEqual(["GET /api/orders/:id", "DELETE /api/orders/:id"]);
  });

  test("reads Python's imports, definitions, FastAPI and Flask routes and requests", () => {
    const found = extract("app/views.py", [
      '"""The shop\'s pages."""',
      "from .models import Order, Item",
      "import requests, os",
      "@router.get('/orders/{order_id}')",
      "def order(order_id): ...",
      "@bp.route('/refund/<int:id>', methods=['POST'])",
      "def refund(id): ...",
      "requests.post(f'https://hooks.slack.com/{token}')",
    ].join("\n"));
    expect(found.doc).toBe("The shop's pages.");
    expect(found.imports).toEqual([{ spec: ".models", names: ["Order", "Item"] }, { spec: "requests", names: [] }, { spec: "os", names: [] }]);
    expect(found.defs).toEqual(["order", "refund"]);
    expect(found.routes.map((route) => `${route.m} ${route.p}`)).toEqual(["GET /orders/:order_id", "POST /refund/:id"]);
    expect(found.requests[0]).toMatchObject({ m: "POST", host: "hooks.slack.com" });
  });

  test("reads PHP's uses and Symfony routes under the class's own route", () => {
    const found = extract("src/Controller/OrderController.php", [
      "<?php",
      "use App\\Service\\Billing;",
      "use Stripe\\StripeClient;",
      "#[Route('/orders')]",
      "final class OrderController {",
      "  #[Route('/{id}/refund', methods: ['POST'])]",
      "  public function refund() {}",
      "}",
    ].join("\n"));
    expect(found.imports.map((one) => one.spec)).toEqual(["App\\Service\\Billing", "Stripe\\StripeClient"]);
    expect(found.defs).toEqual(["OrderController"]);
    expect(found.routes.map((route) => `${route.m} ${route.p}`)).toEqual(["POST /orders/:id/refund"]);
  });

  test("reads Go's imports and its routes, with Go 1.22 methods", () => {
    const found = extract("cmd/server/main.go", 'package main\n\nimport (\n  "net/http"\n  "example.com/tides/store"\n)\n\nfunc Serve() {\n  mux.HandleFunc("GET /tides/{port}", tides)\n  r.Post("/ports", addPort)\n}\n');
    expect(found.imports.map((one) => one.spec)).toEqual(["net/http", "example.com/tides/store"]);
    expect(found.routes.map((route) => `${route.m} ${route.p}`)).toEqual(["GET /tides/{port}", "POST /ports"]);
  });

  test("reads Python's imports that run over lines, as Black writes them", () => {
    const found = extract("app/main.py", "from app.core.config import (\n    settings,\n    Other as O,  # the other one\n)\nfrom .models import (User,\n Order)\n");
    expect(found.imports).toEqual([{ spec: "app.core.config", names: ["settings", "Other"] }, { spec: ".models", names: ["User", "Order"] }]);
  });

  test("reads where routers are mounted, and a router's own prefix", () => {
    expect(extract("api/app.ts", 'const orders = require("./orders");\napp.use("/api/orders", auth, orders);\napp.route("/v2", v2.app);\nfastify.register(users, { prefix: "/users" });').mounts)
      .toEqual([{ prefix: "/api/orders", name: "auth", mustBeRouter: true }, { prefix: "/api/orders", name: "orders" }, { prefix: "/v2", name: "v2", member: "app" }, { prefix: "/users", name: "users" }]);
    expect(extract("app/routes/orders.py", 'router = APIRouter(tags=["orders"], prefix="/orders")\n').prefix).toBe("/orders");
    expect(extract("app/main.py", 'app.include_router(orders.router, prefix="/api")\napp.register_blueprint(shop.bp, url_prefix="/shop")\n').mounts)
      .toEqual([{ prefix: "/api", name: "orders", member: "router" }, { prefix: "/shop", name: "shop", member: "bp", isInstead: true }]);
  });
});
