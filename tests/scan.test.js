import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extract, langOf, namesWritten, singularOf, urlOf } from "../draw/extract.js";
import { aliasesOf, cargoCrateOf, csprojOf, dartPackageOf, endpointFor, packageOf, psr4Of, resolverFor, withoutComments } from "../draw/resolve.js";
import { connect, scan } from "../draw/scan.js";

describe("extract", () => {
  test("reads the titles of the tests a file holds, in each language, at most 60", () => {
    const js = 'describe("tides", () => {\n  it("reads a port", () => {});\n  test.skip(\'skips a storm\', () => {});\n  const ok = /x/.test("not a test");\n  it(`handles ${kind}`, () => {});\n});\n';
    expect(extract("tides.test.ts", js).tests).toEqual(["tides", "reads a port", "skips a storm", "handles ${kind}"]);
    const python = "def test_reads_port():\n    pass\n\nasync def test_waits():\n    pass\n\nclass TestTides:\n    def test_inside(self):\n        pass\n\ndef helper():\n    pass\n";
    expect(extract("test_tides.py", python).tests).toEqual(["test_reads_port", "test_waits", "TestTides", "test_inside"]);
    expect(extract("tides_test.go", "package tides\n\nfunc TestReadsPort(t *testing.T) {}\n\nfunc helper() {}\n").tests).toEqual(["TestReadsPort"]);
    const java = "class TidesTest {\n  @Test\n  void readsPort() {}\n\n  @Test\n  @DisplayName(\"storm\")\n  public void ignoresStorm() {}\n\n  void helper() {}\n}\n";
    expect(extract("TidesTest.java", java).tests).toEqual(["readsPort", "ignoresStorm"]);
    expect(extract("TidesTest.kt", "class TidesTest {\n    @Test\n    fun `reads a port`() {}\n}\n").tests).toEqual(["reads a port"]);
    expect(extract("tides.rs", "#[test]\nfn reads_port() {}\n\n#[tokio::test]\nasync fn waits() {}\n\nfn helper() {}\n").tests).toEqual(["reads_port", "waits"]);
    const dart = "void main() {\n  group('tides', () {\n    test(\"reads a port\", () {});\n    testWidgets('shows the chart', (tester) async {});\n    expect(x.test('no'), isTrue);\n  });\n}\n";
    expect(extract("test/tides_test.dart", dart).tests).toEqual(["tides", "reads a port", "shows the chart"]);
    const csharp = "public class TidesTests\n{\n    [Fact]\n    public void ReadsAPort() {}\n\n    [Theory]\n    [InlineData(1)]\n    public async Task WaitsForTheTide(int hours) {}\n\n    [TestCase(\"a\")]\n    [TestCase(\"b\")]\n    public void Sails(string name) {}\n\n    [TestMethod]\n    void Anchors() {}\n\n    public void Helper() {}\n}\n";
    expect(extract("Tests/TidesTests.cs", csharp).tests).toEqual(["ReadsAPort", "WaitsForTheTide", "Sails", "Anchors"]);
    const rspec = 'RSpec.describe Orders::Checkout do\n  context "with a coupon" do\n    it("takes it off") { }\n    it { is_expected.to be_valid }\n  end\n  describe ".total" do\n  end\nend\n';
    expect(extract("spec/orders/checkout_spec.rb", rspec).tests).toEqual(["Orders::Checkout", "with a coupon", "takes it off", ".total"]);
    const minitest = 'class CheckoutTest < ActiveSupport::TestCase\n  test "places an order" do\n  end\n\n  def test_refunds\n  end\nend\n';
    expect(extract("test/checkout_test.rb", minitest).tests).toEqual(["places an order", "test_refunds"]);
    const exunit = 'defmodule Shop.OrdersTest do\n  use Shop.DataCase\n  describe "create_order/1" do\n    test "saves an order", %{conn: conn} do\n    end\n  end\n  defp test_helper, do: :ok\nend\n';
    expect(extract("test/shop/orders_test.exs", exunit).tests).toEqual(["create_order/1", "saves an order"]);
    const xctest = "final class OrderTests: XCTestCase {\n    override func setUp() {}\n    func testTotalsAnOrder() throws {}\n    func helper() {}\n}\n";
    expect(extract("Tests/ShopTests/OrderTests.swift", xctest).tests).toEqual(["testTotalsAnOrder"]);
    const testing = '@Suite struct Checkout {\n    @Test("takes a coupon off") func coupon() {}\n    @Test(.tags(.fast)) func refunds() async throws {}\n    @Test("with \\(arguments)", arguments: [1, 2]) func many(n: Int) {}\n    @Test func plain() {}\n}\n';
    expect(extract("Tests/ShopTests/Checkout.swift", testing).tests).toEqual(["takes a coupon off", "refunds", "with \\(arguments)", "plain"]);
    const many = Array.from({ length: 70 }, (_, index) => `it("case ${index}", () => {});`).join("\n");
    expect(extract("many.test.js", many).tests).toHaveLength(60);
    expect(extract("plain.ts", "export const x = 1;\n").tests).toEqual([]);
  });

  test("numbers the lines of a big file's requests and routes as fast as a small one's", () => {
    const text = Array.from({ length: 60000 }, (_, index) => `export const get${index} = () => fetch("/api/tides/${index}");`).join("\n");
    const started = performance.now();
    const found = extract("src/client.ts", text);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(found.requests).toHaveLength(60000);
    expect(found.requests.at(-1)).toMatchObject({ path: "/api/tides/59999", line: 60000 });
    expect(extract("app.py", `import x\n\n@app.get("/a")\ndef a(): pass\n\n\n@app.post("/b")\ndef b(): pass\n`).routes.map((route) => route.line)).toEqual([3, 7]);
  });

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

  test("reads the programs a file runs, in each language, by the name written in the call", () => {
    const programs = (path, text) => extract(path, text).programs;
    const js = 'const run = Bun.spawn(["git", "-C", dir]);\nconst top = await exec("git", ["rev-parse"]);\nexecSync("docker compose up");\nawait $`ffmpeg -i ${a}`;\nexecFileSync("herdr-app", ["check"]);\n';
    expect(programs("src/run.ts", js)).toEqual(["git", "docker", "ffmpeg", "herdr-app"]);
    expect(programs("tools/run.py", 'subprocess.run(["git", "status"])\nos.system("convert a.png b.jpg")\n')).toEqual(["git", "convert"]);
    expect(programs("cmd/run.go", 'out, _ := exec.CommandContext(ctx, "docker", "ps").Output()\n')).toEqual(["docker"]);
    expect(programs("src/run.rs", 'let out = Command::new("git").arg("log").output();\n')).toEqual(["git"]);
    expect(programs("src/Run.java", 'new ProcessBuilder("git", "log");\nRuntime.getRuntime().exec("ffmpeg -i x");\n')).toEqual(["git", "ffmpeg"]);
    expect(programs("src/run.php", '$log = shell_exec("git log");\n')).toEqual(["git"]);
  });

  test("leaves out shells, runtimes, a database's exec, a pattern's exec and a program held in a variable", () => {
    const text = 'exec("sh", ["-c", SNIPPET]);\nexec("bun", [script, payload]);\ndb.exec("create table tides (port text)");\n/x/.exec("git");\nspawn(CLAUDE, args);\n';
    expect(extract("src/run.ts", text).programs).toEqual([]);
    expect(extract("src/run.php", '$pdo->exec("delete from tides");\npassthru(\'bin/console tides:dump\', $code);\n').programs).toEqual([]);
  });

  test("leaves out a call shown in a comment", () => {
    const text = '// for example exec("git", ["log"])\n/**\n * Bun.spawn(["docker", "ps"])\n */\nrun(); // then execSync("make all")\nexecSync("make all");\n';
    expect(extract("src/run.ts", text).programs).toEqual(["make"]);
    expect(extract("tools/run.py", '# subprocess.run(["git", "log"])\nsubprocess.run(["rsync", "-a"])\n').programs).toEqual(["rsync"]);
  });

  test("reads Go's imports and its routes, with Go 1.22 methods", () => {
    const found = extract("cmd/server/main.go", 'package main\n\nimport (\n  "net/http"\n  "example.com/tides/store"\n)\n\nfunc Serve() {\n  mux.HandleFunc("GET /tides/{port}", tides)\n  r.Post("/ports", addPort)\n}\n');
    expect(found.imports.map((one) => one.spec)).toEqual(["net/http", "example.com/tides/store"]);
    expect(found.routes.map((route) => `${route.m} ${route.p}`)).toEqual(["GET /tides/{port}", "POST /ports"]);
  });

  test("reads Java's package, imports and top-level types", () => {
    const found = extract("billing/src/main/java/com/shop/billing/Invoice.java", [
      "package com.shop.billing;",
      "",
      "import com.stripe.model.Customer;",
      "import static com.shop.billing.Totals.sum;",
      "import com.shop.orders.*;",
      "",
      "@Entity",
      "public final class Invoice {",
      "  public static class Line {}",
      "}",
      "record Draft(String id) {}",
    ].join("\n"));
    expect(found.lang).toBe("jvm");
    expect(found.namespace).toBe("com.shop.billing");
    expect(found.imports).toEqual([{ spec: "com.stripe.model.Customer", names: ["Customer"] }, { spec: "com.shop.billing.Totals.sum", names: ["sum"] }, { spec: "com.shop.orders.*", names: [] }]);
    expect(found.defs).toEqual(["Invoice", "Draft"]);
  });

  test("reads Kotlin's top-level classes, objects, functions and values, not its private ones", () => {
    const found = extract("app/src/main/kotlin/orders/OrderScreen.kt", [
      "package com.shop.orders",
      "",
      "import com.shop.billing.Invoice as Bill",
      "import kotlinx.coroutines.flow.Flow",
      "",
      "@Composable fun OrderScreen(orders: List<Order>) {}",
      "fun <T : Comparable<T>> List<T>.newestFirst(): List<T> = sortedDescending()",
      "const val PAGE_SIZE = 20",
      "data class Order(val id: String)",
      "object Orders {",
      "    fun inside() {}",
      "}",
      "private fun hidden() {}",
    ].join("\n"));
    expect(found.namespace).toBe("com.shop.orders");
    expect(found.imports).toEqual([{ spec: "com.shop.billing.Invoice", names: ["Invoice"] }, { spec: "kotlinx.coroutines.flow.Flow", names: ["Flow"] }]);
    expect(found.defs).toEqual(["OrderScreen", "newestFirst", "PAGE_SIZE", "Order", "Orders"]);
  });

  test("reads Rust's modules, uses and public items at the file's top level only", () => {
    const found = extract("src/orders.rs", [
      "//! Orders and refunds.",
      "pub mod refunds;",
      "#[cfg(test)]",
      "mod tests;",
      "use std::io::{self, Write};",
      "use crate::billing::{invoice::Invoice, self};",
      "use super::Config as Settings;",
      "use serde::{",
      "    Deserialize,",
      "    Serialize,",
      "};",
      "pub extern crate shop_core as core;",
      "pub struct Order;",
      "pub(crate) fn place() {}",
      "fn private_one() {}",
      "impl Order {",
      "    pub fn total(&self) {}",
      "}",
      "mod inline {",
      "    use super::*;",
      "}",
      'const HELP: &str = "',
      'use the --refund flag; to undo";',
    ].join("\n"));
    expect(found.lang).toBe("rust");
    expect(found.doc).toBe("Orders and refunds.");
    expect(found.imports.map((one) => one.spec)).toEqual([
      "self::refunds", "self::tests", "std::io", "std::io::Write", "crate::billing::invoice::Invoice", "crate::billing", "super::Config", "serde::Deserialize", "serde::Serialize", "shop_core",
    ]);
    expect(found.imports[4].names).toEqual(["Invoice"]);
    expect(found.defs).toEqual(["refunds", "Order", "place"]);
  });

  test("reads Dart's imports, exports and parts, and its public top-level definitions", () => {
    const found = extract("lib/orders/order_screen.dart", [
      "/// The screen that lists the orders.",
      "library orders;",
      "",
      "import 'package:flutter/material.dart';",
      'import "../models/order.dart" show Order, OrderLine;',
      "import 'package:shop/billing/invoice.dart' as billing;",
      "export 'order_tile.dart' hide OrderTileState;",
      "part 'order_screen.g.dart';",
      "part of 'orders.dart';",
      "// import 'gone.dart';",
      "",
      "@immutable",
      "abstract interface class Repository {}",
      "sealed class OrderState {}",
      "mixin Refreshable on State {}",
      "enum Filter { open, paid }",
      "extension OrderList on List<Order> {}",
      "extension on String {}",
      "extension type OrderId(int value) {}",
      "typedef OnPick = void Function(Order order);",
      "class _Hidden {}",
      "Future<List<Order>> loadOrders(String userId) async => [];",
      "T firstOf<T>(List<T> items) => items.first;",
      "Map<String, int> countBy<K extends Comparable<K>>(List<K> keys) => {};",
      "void _helper() {}",
      "final pageSize = compute(20);",
      "class OrderScreen extends StatelessWidget {",
      "  Widget build(BuildContext context) => Text('x');",
      "}",
    ].join("\n"));
    expect(found.lang).toBe("dart");
    expect(found.doc).toBe("The screen that lists the orders.");
    expect(found.imports).toEqual([
      { spec: "package:flutter/material.dart", names: [] },
      { spec: "../models/order.dart", names: ["Order", "OrderLine"] },
      { spec: "package:shop/billing/invoice.dart", names: [] },
      { spec: "order_tile.dart", names: [] },
      { spec: "order_screen.g.dart", names: [] },
    ]);
    expect(found.defs).toEqual(["Repository", "OrderState", "Refreshable", "Filter", "OrderList", "OrderId", "OnPick", "loadOrders", "firstOf", "countBy", "OrderScreen"]);
  });

  test("reads a Dart file with a long run of spaces on one line as fast as any other", () => {
    const started = performance.now();
    expect(extract("lib/generated.dart", `a${" ".repeat(200000)}b\nvoid main() {}\n`).defs).toEqual(["main"]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  test("reads C#'s namespaces, usings, types by their full names, and the names it writes", () => {
    const found = extract("src/Shop.Api/Orders/OrdersController.cs", [
      "// Answers the order endpoints. Uses PaymentGateway behind the scenes.",
      "global using Shop.Core;",
      "using System.Text.Json;",
      "using static Shop.Core.Money;",
      "using Json = Newtonsoft.Json.JsonConvert;",
      "using (var scope = Services.CreateScope()) { }",
      "",
      "namespace Shop.Api.Orders;",
      "",
      "[ApiController]",
      '[Route("orders")]',
      "public sealed partial class OrdersController : ControllerBase",
      "{",
      "    private readonly Orders.Checkout _checkout; // not a Refund",
      "    public IActionResult Get() => Ok(OrderMapper.ToDto(order.Total));",
      "    /// <summary>Returns a ReceiptView.</summary>",
      "}",
      "public record OrderDto(int Id);",
      "internal record struct OrderId(int Value);",
      "public interface IOrderReader { }",
      "public enum Status { Open, Paid }",
      "public delegate Task OrderPlaced(OrderDto order);",
    ].join("\n"));
    expect(found.lang).toBe("csharp");
    expect(found.namespaces).toEqual(["Shop.Api.Orders"]);
    expect(found.usings).toEqual([
      { name: "Shop.Core", isGlobal: true },
      { name: "System.Text.Json" },
      { name: "Shop.Core.Money", isStatic: true },
      { name: "Newtonsoft.Json.JsonConvert", alias: "Json" },
    ]);
    expect(found.imports.map((one) => one.spec)).toEqual(["Shop.Core", "System.Text.Json", "Shop.Core.Money", "Newtonsoft.Json.JsonConvert"]);
    expect(found.defs).toEqual(["OrdersController", "OrderDto", "OrderId", "IOrderReader", "Status", "OrderPlaced"]);
    expect(found.declares).toEqual(["Shop.Api.Orders.OrdersController", "Shop.Api.Orders.OrderDto", "Shop.Api.Orders.OrderId", "Shop.Api.Orders.IOrderReader", "Shop.Api.Orders.Status", "Shop.Api.Orders.OrderPlaced"]);
    expect(found.refs).not.toContain("PaymentGateway");
    expect(found.refs).not.toContain("Refund");
    expect(found.refs).not.toContain("ReceiptView");
    expect(found.refs).not.toContain("Total");
    expect(found.refs).toEqual(expect.arrayContaining(["Orders.Checkout", "OrderMapper.ToDto", "ControllerBase", "OrdersController", "Services.CreateScope"]));
  });

  test("keeps each C# type under the namespace block it is in", () => {
    const found = extract("Legacy.cs", "namespace Shop.Billing\n{\n    public class Invoice { }\n}\nnamespace Shop.Tax\n{\n    public static class Rates { }\n}\npublic class Loose { }\n");
    expect(found.namespaces).toEqual(["Shop.Billing", "Shop.Tax"]);
    expect(found.declares).toEqual(["Shop.Billing.Invoice", "Shop.Tax.Rates", "Shop.Tax.Loose"]);
  });

  test("reads the names code writes, dotted and :: names whole, none from comment lines", () => {
    expect(namesWritten("x = Orders::Checkout.new(order)\n# Gone\n  // Refund\nShop.Orders.Order.Create(a.Total)\n")).toEqual(["Orders::Checkout", "Shop.Orders.Order.Create"]);
  });

  test("reads Ruby's requires, and its classes and modules by their full names with their nesting", () => {
    const found = extract("app/services/orders/checkout_service.rb", [
      "# Places an order. Talks to Billing::Gateway.",
      'require "stripe"',
      "require_relative 'support/money'",
      'require_relative "../payments"',
      "",
      "module Orders",
      "  class CheckoutService < ApplicationService",
      "    class Error < StandardError; end",
      "",
      "    class << self",
      "    end",
      "",
      "    def call",
      "      Payment.create!(order: Order.find(id))",
      "    end",
      "  end",
      "",
      "  module Steps",
      "  end",
      "end",
      "",
      "class ::TopLevel; end",
      "class Admin::Report",
      "end",
    ].join("\n"));
    expect(found.lang).toBe("ruby");
    expect(found.doc).toBe("Places an order. Talks to Billing::Gateway.");
    expect(found.imports.map((one) => one.spec)).toEqual(["stripe", "./support/money", "../payments"]);
    expect(found.defs).toEqual(["Orders", "Orders::CheckoutService", "Orders::CheckoutService::Error", "Orders::Steps", "TopLevel", "Admin::Report"]);
    expect(found.opens.slice(0, 1)).toEqual(["Orders::CheckoutService::Error"]);
    expect(found.opens.at(-1)).toMatch(/^(Orders|TopLevel)$/);
    expect(found.refs).toEqual(expect.arrayContaining(["ApplicationService", "Payment", "Order", "StandardError"]));
    expect(found.refs).not.toContain("Billing::Gateway");
    expect(found.refs).not.toContain("Orders");
    expect(found.refs).not.toContain("Admin::Report");
  });

  test("reads a Ruby file with a long run of spaces after describe or require as fast as any other", () => {
    const started = performance.now();
    expect(extract("spec/big_spec.rb", `describe${" ".repeat(200000)}x\nrequire${" ".repeat(200000)}x\nit "sails" do\nend\n`).tests).toEqual(["sails"]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  test("reads Elixir's modules with their nesting, its aliases, imports, uses and requires", () => {
    const found = extract("lib/shop/orders.ex", [
      "defmodule Shop.Orders do",
      '  @moduledoc """',
      "  Orders, placed through Shop.Billing.",
      '  """',
      "  use Ecto.Schema",
      "  import Ecto.Query, only: [from: 2]",
      "  require Logger",
      "  alias Shop.Repo",
      "  alias Shop.Accounts.{User, Team}",
      "  alias Shop.Payments.Gateway, as: Pay",
      "  alias __MODULE__.Order",
      "",
      "  # Refund is not used here",
      "  @doc \"Places an order with Shop.Inventory.\"",
      "  def place(attrs), do: %Order{} |> Repo.insert() |> notify(Shop.Mailer.deliver(User))",
      "",
      "  defmodule Line do",
      "    defstruct [:sku]",
      "  end",
      "",
      "  defmodule __MODULE__.Summary, do: nil",
      "end",
      "",
      "defprotocol Shop.Priced do",
      "end",
    ].join("\n"));
    expect(found.lang).toBe("elixir");
    expect(found.defs).toEqual(["Shop.Orders", "Shop.Orders.Line", "Shop.Orders.Summary", "Shop.Priced"]);
    expect(found.imports).toEqual([
      { spec: "Ecto.Schema", names: [] },
      { spec: "Ecto.Query", names: [] },
      { spec: "Logger", names: [] },
      { spec: "Shop.Repo", names: ["Repo"] },
      { spec: "Shop.Accounts.User", names: ["User"] },
      { spec: "Shop.Accounts.Team", names: ["Team"] },
      { spec: "Shop.Payments.Gateway", names: ["Pay"] },
      { spec: "Shop.Orders.Order", names: ["Order"] },
    ]);
    expect(found.aliases).toEqual(expect.arrayContaining([{ short: "Line", full: "Shop.Orders.Line" }, { short: "Pay", full: "Shop.Payments.Gateway" }, { short: "Order", full: "Shop.Orders.Order" }]));
    expect(found.refs).toEqual(expect.arrayContaining(["Order", "Repo", "Shop.Mailer", "User"]));
    for (const name of ["Shop.Billing", "Shop.Inventory", "Refund", "Shop.Orders", "Ecto.Schema", "Shop.Repo"]) expect(found.refs).not.toContain(name);
  });

  test("reads the modules a Phoenix router's scopes put before its controllers", () => {
    const router = 'defmodule ShopWeb.Router do\n  use ShopWeb, :router\n  scope "/", ShopWeb do\n    get "/", PageController, :home\n  end\n  scope "/api", ShopWeb.Api, as: :api do\n    resources "/orders", OrderController\n  end\nend\n';
    expect(extract("lib/shop_web/router.ex", router).prefixes).toEqual(["ShopWeb", "ShopWeb.Api"]);
  });

  test("reads Swift's imports, its top-level types and functions, and the names it writes", () => {
    const found = extract("Sources/ShopCore/Order.swift", [
      "/// An order. Paid through PaymentGateway.",
      "import Foundation",
      "@testable import ShopKit",
      "import struct Stripe.Charge",
      "",
      "@MainActor",
      "public final class OrderStore: ObservableObject {",
      "    func load() -> [Order] { Catalog.shared.items(of: Status.open) }",
      "    struct Nested {}",
      "}",
      "public struct Order: Codable, Identifiable { let id: UUID }",
      "enum Status { case open, paid }",
      "protocol Priced {}",
      "actor Ledger {}",
      "typealias OrderID = UUID",
      "func total(_ orders: [Order]) -> Decimal { 0 }",
      "private struct Hidden {}",
      "fileprivate func helper() {}",
      "extension Invoice: Priced {}",
      "// Refund comes later",
    ].join("\n"));
    expect(found.lang).toBe("swift");
    expect(found.imports.map((one) => one.spec)).toEqual(["Foundation", "ShopKit", "Stripe"]);
    expect(found.defs).toEqual(["OrderStore", "Order", "Status", "Priced", "Ledger", "OrderID", "total", "Hidden", "helper"]);
    expect(found.types).toEqual(["OrderStore", "Order", "Status", "Priced", "Ledger", "OrderID", "total"]);
    expect(found.refs).toEqual(expect.arrayContaining(["Catalog", "Invoice", "ObservableObject"]));
    for (const name of ["PaymentGateway", "Refund", "Foundation", "ShopKit"]) expect(found.refs).not.toContain(name);
  });

  test("reads the names Java and Kotlin code writes, names written in full too, none from comments, package or import lines", () => {
    const java = extract("src/main/java/com/shop/orders/OrderService.java", [
      "package com.shop.orders;",
      "",
      "import com.shop.billing.Invoice;",
      "",
      "/**",
      " * Uses RefundPolicy one day.",
      " */",
      "@Service",
      "public class OrderService {",
      "    // Talks to AuditLog",
      "    private final OrderRepository repository; // not Cache",
      "    com.shop.billing.TaxRate rate() { return Order.Status.OPEN.rate(); }",
      "    Invoice bill() { return repository.byId(1).invoice(); }",
      "}",
    ].join("\n"));
    expect(java.refs).toEqual(expect.arrayContaining(["Service", "OrderService", "OrderRepository", "com.shop.billing.TaxRate", "Order.Status.OPEN", "Invoice"]));
    for (const name of ["RefundPolicy", "AuditLog", "Cache", "com.shop.billing.Invoice", "com.shop.orders"]) expect(java.refs).not.toContain(name);
    const kotlin = extract("app/src/main/kotlin/com/shop/orders/OrderScreen.kt", "package com.shop.orders\n\n@Composable\nfun OrderScreen(viewModel: OrderViewModel) = Text(PAGE_SIZE)\n");
    expect(kotlin.refs).toEqual(["Composable", "OrderScreen", "OrderViewModel", "Text", "PAGE_SIZE"]);
  });

  test("reads the classes a Rails model's associations name, from their symbol or class_name", () => {
    const found = extract("app/models/customer.rb", [
      "class Customer < ApplicationRecord",
      "  has_many :orders, dependent: :destroy",
      "  has_one :address",
      "  has_many :line_items, through: :orders",
      "  has_and_belongs_to_many :tags",
      '  has_many :invoices, class_name: "Billing::Invoice"',
      "  has_many(:notes, :class_name => '::Memo')",
      "  belongs_to :account, optional: true",
      "  belongs_to :commentable, polymorphic: true",
      "  # has_many :refunds",
      '  scope :recent, -> { where(kind: "has_many :coupons") }',
      "end",
    ].join("\n"));
    expect(found.refs).toEqual(expect.arrayContaining(["Order", "Address", "LineItem", "Tag", "Billing::Invoice", "Memo", "Account"]));
    for (const name of ["Commentable", "Refund", "Coupon", "Invoice", "Note"]) expect(found.refs).not.toContain(name);
  });

  test("makes the plural names of models singular, as Rails does for the usual ones", () => {
    const plurals = ["orders", "line_items", "categories", "addresses", "boxes", "statuses", "people", "children", "matches", "wishes", "quizzes", "knives", "halves", "archives", "heroes", "shoes", "movies", "news", "equipment", "buses", "analyses", "user_profiles", "status"];
    expect(plurals.map(singularOf)).toEqual(["order", "line_item", "category", "address", "box", "status", "person", "child", "match", "wish", "quiz", "knife", "half", "archive", "hero", "shoe", "movie", "news", "equipment", "bus", "analysis", "user_profile", "status"]);
  });

  test("leaves Scala and Groovy unread", () => {
    expect(extract("src/Main.scala", "package shop\nimport shop.orders._\nclass Main\n").imports).toEqual([]);
  });

  test("reads Python's imports that run over lines, as Black writes them", () => {
    const found = extract("app/main.py", "from app.core.config import (\n    settings,\n    Other as O,  # the other one\n)\nfrom .models import (User,\n Order)\n");
    expect(found.imports).toEqual([{ spec: "app.core.config", names: ["settings", "Other"] }, { spec: ".models", names: ["User", "Order"] }]);
  });

  test("reads where routers are mounted, and a router's own prefix", () => {
    expect(extract("api/app.ts", 'const orders = require("./orders");\napp.use("/api/orders", auth, orders);\napp.route("/v2", v2.app);\nfastify.register(users, { prefix: "/users" });').mounts)
      .toEqual([{ prefix: "/api/orders", name: "orders" }, { prefix: "/v2", name: "v2" }, { prefix: "/users", name: "users" }]);
    expect(extract("app/routes/orders.py", 'router = APIRouter(tags=["orders"], prefix="/orders")\n').prefix).toBe("/orders");
    expect(extract("app/main.py", 'app.include_router(orders.router, prefix="/api")\napp.register_blueprint(shop.bp, url_prefix="/shop")\n').mounts)
      .toEqual([{ prefix: "/api", name: "orders" }, { prefix: "/shop", name: "shop" }]);
  });

  test("knows code from other files", () => {
    expect([langOf("a/b.tsx"), langOf("x.py"), langOf("run.sh"), langOf("README.md"), langOf("logo.png")]).toEqual(["js", "python", "shell", null, null]);
  });

  test("keeps an address's path, its variable parts as :p", () => {
    expect(urlOf("${base}/orders/${id}?full=1")).toEqual({ host: null, path: "/orders/:p" });
    expect(urlOf("https://api.stripe.com")).toEqual({ host: "api.stripe.com", path: "/" });
    expect(urlOf("${url}")).toBeNull();
  });

  test("keeps the path of an address whose host or port is a variable", () => {
    expect(urlOf("http://${host}/orders")).toEqual({ host: null, path: "/orders" });
    expect(urlOf("http://localhost:${PORT}/api/orders")).toEqual({ host: "localhost", path: "/api/orders" });
  });
});

describe("resolve", () => {
  const files = [
    { path: "web/src/page.tsx", repo: "", lang: "js" },
    { path: "web/src/lib/client.ts", repo: "", lang: "js" },
    { path: "web/src/ui/index.tsx", repo: "", lang: "js" },
    { path: "api/app/__init__.py", repo: "", lang: "python" },
    { path: "api/app/models.py", repo: "", lang: "python" },
    { path: "api/app/views.py", repo: "", lang: "python" },
    { path: "php/src/Service/Billing.php", repo: "", lang: "php" },
    { path: "php/src/Controller/Orders.php", repo: "", lang: "php" },
  ];
  const resolve = resolverFor(files, {
    aliases: aliasesOf('{ // the web app\n "compilerOptions": { "baseUrl": "src", "paths": { "@lib/*": ["lib/*"], "ui": ["ui/index.tsx"], }, } }', "web"),
    psr4: psr4Of('{"autoload": {"psr-4": {"App\\\\": "src/"}}}', "php"),
  });
  const page = files[0];

  test("follows relative imports, tsconfig paths, exact names and baseUrl", () => {
    expect(resolve(page, "./lib/client").files).toEqual(["web/src/lib/client.ts"]);
    expect(resolve(page, "@lib/client").files).toEqual(["web/src/lib/client.ts"]);
    expect(resolve(page, "ui").files).toEqual(["web/src/ui/index.tsx"]);
    expect(resolve(page, "lib/client").files).toEqual(["web/src/lib/client.ts"]);
    expect(resolve(page, "react-dom/client")).toEqual({ files: [], pkg: "react-dom" });
    expect(resolve(page, "node:fs")).toEqual({ files: [], pkg: null });
  });

  test("follows an import to a project's own .d.ts file only when no code file answers it", () => {
    const typed = [
      { path: "app/src/deck.ts", repo: "", lang: "js" },
      { path: "app/types/index.d.ts", repo: "", lang: "js" },
      { path: "app/src/tides.ts", repo: "", lang: "js" },
      { path: "app/src/tides.d.ts", repo: "", lang: "js" },
      { path: "app/src/lib/thing.js", repo: "", lang: "js" },
      { path: "app/src/lib/thing.d.ts", repo: "", lang: "js" },
      { path: "app/src/env.d.ts", repo: "", lang: "js" },
    ];
    const resolveTyped = resolverFor(typed);
    const deck = typed[0];
    expect(resolveTyped(deck, "../types").files).toEqual(["app/types/index.d.ts"]);
    expect(resolveTyped(deck, "./tides").files).toEqual(["app/src/tides.ts"]);
    expect(resolveTyped(deck, "./lib/thing").files).toEqual(["app/src/lib/thing.js"]);
    expect(resolveTyped(deck, "./env").files).toEqual(["app/src/env.d.ts"]);
  });

  test("reads a tsconfig with globs in its strings and comments around them, as Next.js writes it", () => {
    const next = '{\n  // Next.js\n  "compilerOptions": { /* where */ "baseUrl": ".", "paths": { "@/*": ["./src/*"] } },\n  "include": ["**/*.ts", "**/*.tsx"],\n}';
    expect(JSON.parse(withoutComments(next)).include).toEqual(["**/*.ts", "**/*.tsx"]);
    expect(aliasesOf(next, "web")[0]).toEqual({ dir: "web", prefix: "@/", isExact: false, targets: ["web/src"] });
  });

  test("follows Python's imports rooted in a folder below the repo's top", () => {
    const backend = [
      { path: "backend/app/__init__.py", repo: "", lang: "python" },
      { path: "backend/app/main.py", repo: "", lang: "python" },
      { path: "backend/app/core/__init__.py", repo: "", lang: "python" },
      { path: "backend/app/core/config.py", repo: "", lang: "python" },
    ];
    const resolveBackend = resolverFor(backend);
    expect(resolveBackend(backend[1], "app.core.config", ["settings"]).files).toEqual(["backend/app/core/config.py"]);
    expect(resolveBackend(backend[1], "config")).toEqual({ files: [], pkg: "config" });
  });

  test("follows Python's relative and absolute imports, a module named in from-import too", () => {
    const views = files[5];
    expect(resolve(views, ".models", ["Order"]).files).toEqual(["api/app/models.py"]);
    expect(resolve(views, ".", ["models"]).files).toEqual(["api/app/models.py"]);
    expect(resolve(views, "requests")).toEqual({ files: [], pkg: "requests" });
    expect(resolve(views, "json")).toEqual({ files: [], pkg: null });
  });

  test("follows PHP's uses through composer's PSR-4 roots", () => {
    expect(resolve(files[7], "App\\Service\\Billing").files).toEqual(["php/src/Service/Billing.php"]);
    expect(resolve(files[7], "Stripe\\StripeClient")).toEqual({ files: [], pkg: "Stripe" });
  });

  test("follows Java's and Kotlin's imports through the packages their files declare", () => {
    const jvm = [
      { path: "billing/src/main/java/com/shop/billing/Invoice.java", repo: "", lang: "jvm", namespace: "com.shop.billing", defs: ["Invoice"] },
      { path: "app/src/main/kotlin/orders/OrderScreen.kt", repo: "", lang: "jvm", namespace: "com.shop.orders", defs: ["OrderScreen", "PAGE_SIZE"] },
      { path: "app/src/main/kotlin/orders/Formats.kt", repo: "", lang: "jvm", namespace: "com.shop.orders", defs: ["formatTotal"] },
    ];
    const resolveJvm = resolverFor(jvm);
    const screen = jvm[1];
    expect(resolveJvm(screen, "com.shop.billing.Invoice").files).toEqual(["billing/src/main/java/com/shop/billing/Invoice.java"]);
    expect(resolveJvm(screen, "com.shop.orders.formatTotal").files).toEqual(["app/src/main/kotlin/orders/Formats.kt"]);
    expect(resolveJvm(screen, "com.shop.billing.Invoice.Line").files).toEqual(["billing/src/main/java/com/shop/billing/Invoice.java"]);
    expect(resolveJvm(screen, "com.shop.billing.Invoice.create").files).toEqual(["billing/src/main/java/com/shop/billing/Invoice.java"]);
    expect(resolveJvm(screen, "com.shop.orders.*").files).toEqual(["app/src/main/kotlin/orders/OrderScreen.kt", "app/src/main/kotlin/orders/Formats.kt"]);
    expect(resolveJvm(screen, "com.stripe.model.Customer")).toEqual({ files: [], pkg: "com.stripe" });
    expect(resolveJvm(screen, "java.util.List")).toEqual({ files: [], pkg: null });
  });

  test("takes an import of the project's own code that leads to no file for no outside package", () => {
    const petclinic = [{ path: "src/owner/OwnerController.java", repo: "", lang: "jvm", namespace: "org.springframework.samples.petclinic.owner", defs: ["OwnerController"] }];
    const resolveOwn = resolverFor(petclinic);
    expect(resolveOwn(petclinic[0], "org.springframework.samples.petclinic.R")).toEqual({ files: [], pkg: null });
    expect(resolveOwn(petclinic[0], "org.springframework.stereotype.Controller")).toEqual({ files: [], pkg: "org.springframework" });
  });

  test("follows Rust's modules and uses through the crate's folders and the workspace's crates", () => {
    const rust = ["src/lib.rs", "src/main.rs", "src/orders.rs", "src/orders/refunds.rs", "src/billing/mod.rs", "src/billing/invoice.rs", "tests/checkout.rs", "tests/common/mod.rs", "crates/core/src/lib.rs", "crates/core/src/money.rs"]
      .map((path) => ({ path, repo: "", lang: "rust" }));
    const at = (path) => rust.find((file) => file.path === path);
    const resolveRust = resolverFor(rust, { crates: [cargoCrateOf('[package]\nname = "shop"\n', ""), cargoCrateOf('[package]\nname = "shop-core"\n', "crates/core")] });
    const leads = (from, spec) => resolveRust(at(from), spec).files;
    expect(leads("src/lib.rs", "self::orders")).toEqual(["src/orders.rs"]);
    expect(leads("src/orders.rs", "self::refunds")).toEqual(["src/orders/refunds.rs"]);
    expect(leads("src/billing/mod.rs", "self::invoice")).toEqual(["src/billing/invoice.rs"]);
    expect(leads("src/orders/refunds.rs", "super::Order")).toEqual(["src/orders.rs"]);
    expect(leads("src/orders/refunds.rs", "crate::billing::invoice::Invoice")).toEqual(["src/billing/invoice.rs"]);
    expect(leads("src/orders/refunds.rs", "crate::Config")).toEqual(["src/lib.rs"]);
    expect(leads("src/lib.rs", "billing::invoice")).toEqual(["src/billing/invoice.rs"]);
    expect(leads("src/main.rs", "shop::orders::Order")).toEqual(["src/orders.rs"]);
    expect(leads("src/orders.rs", "shop_core::money::Money")).toEqual(["crates/core/src/money.rs"]);
    expect(leads("tests/checkout.rs", "self::common")).toEqual(["tests/common/mod.rs"]);
    expect(resolveRust(at("src/orders.rs"), "serde::Serialize")).toEqual({ files: [], pkg: "serde" });
    expect(resolveRust(at("src/orders.rs"), "std::io::Write")).toEqual({ files: [], pkg: null });
  });

  test("follows Dart's relative and package: imports through each pubspec's package", () => {
    const dart = ["app/lib/main.dart", "app/lib/screens/orders.dart", "app/lib/models/order.dart", "packages/billing/lib/invoice.dart", "packages/billing/lib/src/tax.dart"]
      .map((path) => ({ path, repo: "", lang: "dart" }));
    const at = (path) => dart.find((file) => file.path === path);
    const resolveDart = resolverFor(dart, { dartPackages: [dartPackageOf("name: shop\nversion: 1.0.0\n", "app"), dartPackageOf("name: 'billing'\n", "packages/billing")] });
    expect(resolveDart(at("app/lib/screens/orders.dart"), "../models/order.dart")).toEqual({ files: ["app/lib/models/order.dart"], pkg: null });
    expect(resolveDart(at("app/lib/main.dart"), "package:shop/screens/orders.dart").files).toEqual(["app/lib/screens/orders.dart"]);
    expect(resolveDart(at("app/lib/main.dart"), "package:billing/invoice.dart").files).toEqual(["packages/billing/lib/invoice.dart"]);
    expect(resolveDart(at("packages/billing/lib/invoice.dart"), "src/tax.dart").files).toEqual(["packages/billing/lib/src/tax.dart"]);
    expect(resolveDart(at("app/lib/main.dart"), "package:shop/gone.dart")).toEqual({ files: [], pkg: null });
    expect(resolveDart(at("app/lib/main.dart"), "package:flutter_bloc/flutter_bloc.dart")).toEqual({ files: [], pkg: "flutter_bloc" });
    expect(resolveDart(at("app/lib/main.dart"), "dart:async")).toEqual({ files: [], pkg: null });
    expect(dartPackageOf("description: no name here\n", "")).toBeNull();
  });

  test("looks a C# name up under the file's namespaces, its usings, its project's global usings and its aliases", () => {
    const cs = (path, fields) => ({ path, repo: "", lang: "csharp", namespaces: [], usings: [], declares: [], refs: [], ...fields });
    const files = [
      cs("src/Api/Orders/OrdersController.cs", { namespaces: ["Shop.Api.Orders"], usings: [{ name: "Shop.Billing" }, { name: "Inv", alias: "Inv" }, { name: "Shop.Tax.Rates", isStatic: true }], declares: ["Shop.Api.Orders.OrdersController"] }),
      cs("src/Api/Orders/Checkout.cs", { namespaces: ["Shop.Api.Orders"], declares: ["Shop.Api.Orders.Checkout"] }),
      cs("src/Api/Mapper.cs", { namespaces: ["Shop.Api"], declares: ["Shop.Api.Mapper"] }),
      cs("src/Api/GlobalUsings.cs", { usings: [{ name: "Shop.Shared", isGlobal: true }] }),
      cs("src/Billing/Invoice.cs", { namespaces: ["Shop.Billing"], declares: ["Shop.Billing.Invoice"] }),
      cs("src/Billing/Invoice.Lines.cs", { namespaces: ["Shop.Billing"], declares: ["Shop.Billing.Invoice"] }),
      cs("src/Shared/Clock.cs", { namespaces: ["Shop.Shared"], declares: ["Shop.Shared.Clock"] }),
      cs("src/Tax/Rates.cs", { namespaces: ["Shop.Tax"], declares: ["Shop.Tax.Rates"] }),
      cs("tools/Clock.cs", { namespaces: ["Tools"], declares: ["Tools.Clock"] }),
      cs("tools/Report.cs", { namespaces: ["Tools"], usings: [], declares: ["Tools.Report"] }),
    ];
    files[0].usings[1] = { name: "Shop.Billing.Invoice", alias: "Inv" };
    const resolve = resolverFor(files, { csprojs: [csprojOf('<Project><ItemGroup><Using Include="Shop.Tax" /><Using Include="X.Y" Alias="Z" /></ItemGroup></Project>', "src/Api"), csprojOf("<Project />", "tools")] });
    const at = (path) => files.find((file) => file.path === path);
    const controller = at("src/Api/Orders/OrdersController.cs");
    expect(resolve.inScope(controller, "Checkout")).toEqual(["src/Api/Orders/Checkout.cs"]);
    expect(resolve.inScope(controller, "Mapper.Map")).toEqual(["src/Api/Mapper.cs"]);
    expect(resolve.inScope(controller, "Invoice")).toEqual(["src/Billing/Invoice.cs", "src/Billing/Invoice.Lines.cs"]);
    expect(resolve.inScope(controller, "Inv.Total")).toEqual(["src/Billing/Invoice.cs", "src/Billing/Invoice.Lines.cs"]);
    expect(resolve.inScope(controller, "Clock")).toEqual(["src/Shared/Clock.cs"]);
    expect(resolve.inScope(controller, "Rates")).toEqual(["src/Tax/Rates.cs"]);
    expect(resolve.inScope(controller, "Shop.Billing.Invoice")).toEqual(["src/Billing/Invoice.cs", "src/Billing/Invoice.Lines.cs"]);
    expect(resolve.inScope(controller, "OrdersController")).toEqual([]);
    expect(resolve.inScope(controller, "Console.WriteLine")).toEqual([]);
    expect(resolve.inScope(at("src/Billing/Invoice.cs"), "Invoice")).toEqual(["src/Billing/Invoice.Lines.cs"]);
    expect(resolve.inScope(at("tools/Report.cs"), "Clock")).toEqual(["tools/Clock.cs"]);
    expect(resolve(controller, "Shop.Tax.Rates")).toEqual({ files: ["src/Tax/Rates.cs"], pkg: null });
    expect(resolve(controller, "Shop.Billing")).toEqual({ files: [], pkg: null });
    expect(resolve(controller, "Shop")).toEqual({ files: [], pkg: null });
    expect(resolve(controller, "Stripe.Checkout")).toEqual({ files: [], pkg: "Stripe.Checkout" });
    expect(resolve(controller, "Newtonsoft.Json.Linq")).toEqual({ files: [], pkg: "Newtonsoft.Json" });
    expect(resolve(controller, "System.Text.Json")).toEqual({ files: [], pkg: null });
    expect(csprojOf('<Using Include="Shop.Tax" />\n<Using Include="Shop.Math" Static="true" />', "src")).toEqual({ dir: "src", usings: ["Shop.Tax"] });
  });

  test("follows Ruby's requires, and in a Rails app the names its files are loaded by", () => {
    const rb = (path, fields) => ({ path, repo: "", lang: "ruby", imports: [], declares: [], opens: [], refs: [], ...fields });
    const files = [
      rb("config/application.rb", { declares: ["Shop", "Shop::Application"] }),
      rb("app/controllers/orders_controller.rb", { declares: ["OrdersController"], opens: ["OrdersController"] }),
      rb("app/controllers/application_controller.rb"),
      rb("app/controllers/admin/reports_controller.rb", { declares: ["Admin", "Admin::ReportsController"], opens: ["Admin::ReportsController", "Admin"] }),
      rb("app/controllers/admin/order.rb"),
      rb("app/models/order.rb"),
      rb("app/models/concerns/sluggable.rb"),
      rb("app/services/orders/checkout_service.rb"),
      rb("lib/shop/money.rb"),
      rb("lib/tasks/helper.rb"),
      rb("spec/rails_helper.rb"),
      rb("spec/support/factories.rb"),
    ];
    const resolve = resolverFor(files);
    const at = (path) => files.find((file) => file.path === path);
    const controller = at("app/controllers/orders_controller.rb");
    expect(resolve.inScope(controller, "Order")).toEqual(["app/models/order.rb"]);
    expect(resolve.inScope(controller, "ApplicationController")).toEqual(["app/controllers/application_controller.rb"]);
    expect(resolve.inScope(controller, "Sluggable")).toEqual(["app/models/concerns/sluggable.rb"]);
    expect(resolve.inScope(controller, "Orders::CheckoutService")).toEqual(["app/services/orders/checkout_service.rb"]);
    expect(resolve.inScope(controller, "Shop::Money")).toEqual(["lib/shop/money.rb"]);
    expect(resolve.inScope(controller, "OrdersController")).toEqual([]);
    expect(resolve.inScope(controller, "Rails")).toEqual([]);
    expect(resolve.inScope(at("app/controllers/admin/reports_controller.rb"), "Order")).toEqual(["app/controllers/admin/order.rb"]);
    expect(resolve(at("spec/support/factories.rb"), "rails_helper")).toEqual({ files: ["spec/rails_helper.rb"], pkg: null });
    expect(resolve(controller, "shop/money")).toEqual({ files: ["lib/shop/money.rb"], pkg: null });
    expect(resolve(at("lib/shop/money.rb"), "../tasks/helper")).toEqual({ files: ["lib/tasks/helper.rb"], pkg: null });
    expect(resolve(at("spec/rails_helper.rb"), "./support/factories")).toEqual({ files: ["spec/support/factories.rb"], pkg: null });
    expect(resolve(controller, "aws-sdk-s3")).toEqual({ files: [], pkg: "aws-sdk-s3" });
    expect(resolve(controller, "stripe/checkout")).toEqual({ files: [], pkg: "stripe" });
    expect(resolve(controller, "net/http")).toEqual({ files: [], pkg: null });
    expect(resolve(controller, "json")).toEqual({ files: [], pkg: null });
    const gem = [rb("lib/gem/orders.rb", { opens: ["Gem"] }), rb("lib/gem/order.rb", { declares: ["Order"] })];
    expect(resolverFor(gem).inScope(gem[0], "Order")).toEqual([]);
  });

  test("looks an Elixir name up in full, through its aliases, and under a router's scopes", () => {
    const ex = (path, fields) => ({ path, repo: "", lang: "elixir", imports: [], declares: [], aliases: [], prefixes: [], refs: [], ...fields });
    const files = [
      ex("lib/shop/orders.ex", { declares: ["Shop.Orders", "Shop.Orders.Line"], aliases: [{ short: "Repo", full: "Shop.Repo" }, { short: "Pay", full: "Shop.Payments.Gateway" }, { short: "Line", full: "Shop.Orders.Line" }] }),
      ex("lib/shop/orders/order.ex", { declares: ["Shop.Orders.Order"] }),
      ex("lib/shop/repo.ex", { declares: ["Shop.Repo"] }),
      ex("lib/shop/payments/gateway.ex", { declares: ["Shop.Payments.Gateway"] }),
      ex("lib/shop.ex", { declares: ["Shop"] }),
      ex("lib/shop_web/router.ex", { declares: ["ShopWeb.Router"], prefixes: ["ShopWeb"] }),
      ex("lib/shop_web/controllers/page_controller.ex", { declares: ["ShopWeb.PageController"] }),
    ];
    const resolve = resolverFor(files);
    const orders = files[0];
    expect(resolve.inScope(orders, "Shop.Orders.Order")).toEqual(["lib/shop/orders/order.ex"]);
    expect(resolve.inScope(orders, "Repo")).toEqual(["lib/shop/repo.ex"]);
    expect(resolve.inScope(orders, "Pay")).toEqual(["lib/shop/payments/gateway.ex"]);
    expect(resolve.inScope(orders, "Line")).toEqual([]);
    expect(resolve.inScope(orders, "Shop.Missing")).toEqual([]);
    expect(resolve.inScope(orders, "Enum")).toEqual([]);
    expect(resolve.inScope(files[5], "PageController")).toEqual(["lib/shop_web/controllers/page_controller.ex"]);
    expect(resolve.inScope(orders, "PageController")).toEqual([]);
    expect(resolve(orders, "Shop.Repo")).toEqual({ files: ["lib/shop/repo.ex"], pkg: null });
    expect(resolve(orders, "Shop.Generated.Thing")).toEqual({ files: [], pkg: null });
    expect(resolve(orders, "Shop.Orders")).toEqual({ files: [], pkg: null });
    expect(resolve(orders, "Ecto.Query")).toEqual({ files: [], pkg: "Ecto" });
    expect(resolve(orders, "Phoenix.LiveView")).toEqual({ files: [], pkg: "Phoenix" });
    expect(resolve(orders, "GenServer")).toEqual({ files: [], pkg: null });
    expect(resolve(orders, "Logger")).toEqual({ files: [], pkg: null });
  });

  test("looks a Swift name up in its own module, the project's modules it imports, and in full", () => {
    const sw = (path, fields) => ({ path, repo: "", lang: "swift", imports: [], types: [], refs: [], ...fields });
    const files = [
      sw("Package.swift"),
      sw("Sources/ShopCore/Order.swift", { types: ["Order"] }),
      sw("Sources/ShopCore/Order+Totals.swift"),
      sw("Sources/ShopCore/Catalog.swift", { types: ["Catalog"] }),
      sw("Sources/ShopUI/OrderView.swift", { imports: [{ spec: "ShopCore" }, { spec: "SwiftUI" }], types: ["OrderView", "Catalog"] }),
      sw("Sources/ShopUI/Theme.swift", { types: ["Theme"] }),
      sw("Sources/Payments/Order.swift", { types: ["Order"] }),
      sw("Tests/ShopCoreTests/OrderTests.swift", { imports: [{ spec: "ShopCore" }, { spec: "XCTest" }] }),
      sw("App/MyApp/ContentView.swift", { types: ["ContentView"] }),
    ];
    const resolve = resolverFor(files);
    const at = (path) => files.find((file) => file.path === path);
    const view = at("Sources/ShopUI/OrderView.swift");
    expect(resolve.inScope(view, "Order")).toEqual(["Sources/ShopCore/Order.swift"]);
    expect(resolve.inScope(view, "Theme")).toEqual(["Sources/ShopUI/Theme.swift"]);
    expect(resolve.inScope(view, "Catalog")).toEqual([]);
    expect(resolve.inScope(view, "Order.Status")).toEqual(["Sources/ShopCore/Order.swift"]);
    expect(resolve.inScope(view, "Payments.Order")).toEqual(["Sources/Payments/Order.swift"]);
    expect(resolve.inScope(at("Sources/ShopCore/Order+Totals.swift"), "Order")).toEqual(["Sources/ShopCore/Order.swift"]);
    expect(resolve.inScope(at("Tests/ShopCoreTests/OrderTests.swift"), "Catalog")).toEqual(["Sources/ShopCore/Catalog.swift"]);
    expect(resolve.inScope(at("Sources/Payments/Order.swift"), "Catalog")).toEqual([]);
    expect(resolve(view, "ShopCore")).toEqual({ files: [], pkg: null });
    expect(resolve(view, "SwiftUI")).toEqual({ files: [], pkg: null });
    expect(resolve(view, "Alamofire")).toEqual({ files: [], pkg: "Alamofire" });
    const app = [sw("MyApp/ContentView.swift", { types: ["ContentView"] }), sw("MyApp/Models/Order.swift", { types: ["Order"] })];
    expect(resolverFor(app).inScope(app[0], "Order")).toEqual(["MyApp/Models/Order.swift"]);
  });

  test("looks a Java or Kotlin name up in its own package, its wildcard packages, then in full, leaving imported names to their imports", () => {
    const jvm = (path, namespace, defs, imports = []) => ({ path, repo: "", lang: "jvm", namespace, defs, imports, refs: [] });
    const files = [
      jvm("orders/OrderService.java", "com.shop.orders", ["OrderService"], [{ spec: "com.shop.billing.Invoice" }, { spec: "com.shop.orders.data.*" }]),
      jvm("orders/Order.java", "com.shop.orders", ["Order"]),
      jvm("orders/Prices.kt", "com.shop.orders", ["PAGE_SIZE", "formatPrice", "Price"]),
      jvm("billing/Invoice.java", "com.shop.billing", ["Invoice"]),
      jvm("billing/TaxRate.java", "com.shop.billing", ["TaxRate"]),
      jvm("other/Order.java", "com.shop.other", ["Order"]),
      jvm("orders/data/OrderRepository.java", "com.shop.orders.data", ["OrderRepository"]),
      jvm("Main.java", "", ["Main"]),
      jvm("Helper.java", "", ["Helper"]),
    ];
    const resolve = resolverFor(files);
    const service = files[0];
    expect(resolve.inScope(service, "Order")).toEqual(["orders/Order.java"]);
    expect(resolve.inScope(service, "Order.Status")).toEqual(["orders/Order.java"]);
    expect(resolve.inScope(service, "PAGE_SIZE")).toEqual(["orders/Prices.kt"]);
    expect(resolve.inScope(service, "Price")).toEqual(["orders/Prices.kt"]);
    expect(resolve.inScope(service, "com.shop.billing.TaxRate")).toEqual(["billing/TaxRate.java"]);
    expect(resolve.inScope(service, "com.shop.other.Order")).toEqual(["other/Order.java"]);
    expect(resolve.inScope(service, "Invoice")).toEqual([]);
    expect(resolve.inScope(service, "TaxRate")).toEqual([]);
    expect(resolve.inScope(service, "OrderRepository")).toEqual(["orders/data/OrderRepository.java"]);
    expect(resolve.inScope(service, "OrderService")).toEqual([]);
    expect(resolve.inScope(service, "String")).toEqual([]);
    expect(resolve.inScope(files[7], "Helper")).toEqual(["Helper.java"]);
  });

  test("names a crate as its code uses it, and none for a workspace's own Cargo.toml", () => {
    expect(cargoCrateOf('[package]\nname = "grep-searcher"\nversion = "0.1.0"\n\n[dependencies]\nname = "not-this"\n', "crates/searcher")).toEqual({ dir: "crates/searcher", name: "grep_searcher" });
    expect(cargoCrateOf('[package]\nname = "ripgrep"\n\n[lib]\nname = "rg"\n\n[[bin]]\nname = "rg-cli"\n', "")).toEqual({ dir: "", name: "rg" });
    expect(cargoCrateOf('[workspace]\nmembers = ["crates/*"]\n', "")).toBeNull();
  });

  test("names packages as their registries do", () => {
    expect([packageOf("@sendgrid/mail/lib", "js"), packageOf("stripe", "js"), packageOf("fs", "js"), packageOf("github.com/gin-gonic/gin/render", "go")]).toEqual(["@sendgrid/mail", "stripe", null, "github.com/gin-gonic/gin"]);
    expect([packageOf("com.stripe.model.Customer", "jvm"), packageOf("dagger.Module", "jvm"), packageOf("kotlinx.coroutines.flow.*", "jvm"), packageOf("kotlin.collections.List", "jvm"), packageOf("android.os.Bundle", "jvm")]).toEqual(["com.stripe", "dagger", "kotlinx.coroutines", null, null]);
    expect([packageOf("tokio::sync::mpsc", "rust"), packageOf("::serde_json::Value", "rust"), packageOf("std::io", "rust"), packageOf("crate::orders", "rust")]).toEqual(["tokio", "serde_json", null, null]);
  });
});

describe("endpointFor", () => {
  const routes = [
    { file: "api/orders.ts", m: "GET", p: "/api/orders/:id" },
    { file: "api/orders.ts", m: "POST", p: "/api/orders" },
    { file: "api/ports.ts", m: "ANY", p: "/ports" },
  ];
  const ask = (m, path) => endpointFor({ file: "web/client.ts", m, path }, routes)?.p ?? null;

  test("matches a request to the endpoint whose path it ends like", () => {
    expect(ask("GET", "/api/orders/:p")).toBe("/api/orders/:id");
    expect(ask("GET", "/orders/:p")).toBe("/api/orders/:id");
    expect(ask("POST", "/v2/api/orders")).toBe("/api/orders");
    expect(ask("ANY", "/ports")).toBe("/ports");
  });

  test("leaves a request two endpoints in different files answer as well unmatched", () => {
    const twins = [{ file: "api/orders.ts", m: "POST", p: "/:id/refund" }, { file: "api/payments.ts", m: "POST", p: "/:id/refund" }];
    expect(endpointFor({ file: "web/client.ts", m: "POST", path: "/api/orders/:p/refund" }, twins)).toBeNull();
  });

  test("leaves a request with another method or no fixed part in common unmatched", () => {
    expect(ask("DELETE", "/api/orders")).toBeNull();
    expect(ask("GET", "/:p")).toBeNull();
    expect(ask("GET", "/tides")).toBeNull();
  });
});

describe("connect", () => {
  const file = (path, fields) => ({ path, repo: "", lang: "js", imports: [], routes: [], requests: [], mounts: [], prefix: "", defs: [], ...fields });
  const files = [
    file("api/app.ts", { imports: [{ spec: "./orders", names: ["orders"] }, { spec: "./payments", names: ["payments"] }], mounts: [{ prefix: "/api/orders", name: "orders" }, { prefix: "/api/payments", name: "payments" }] }),
    file("api/orders.ts", { routes: [{ m: "POST", p: "/:id/refund", line: 3 }] }),
    file("api/payments.ts", { routes: [{ m: "POST", p: "/:id/refund", line: 4 }] }),
    file("web/client.ts", { requests: [{ m: "POST", host: null, path: "/api/orders/:p/refund", line: 1 }] }),
  ];
  const resolve = (from, spec) => ({ files: [`api/${spec.slice(2)}.ts`], pkg: null });
  const connected = connect(files, resolve);

  test("puts each router's routes under the path it is mounted at", () => {
    expect(connected.routes.map((route) => `${route.m} ${route.p} ${route.file}`)).toEqual(["POST /api/orders/:id/refund api/orders.ts", "POST /api/payments/:id/refund api/payments.ts"]);
  });

  test("links a request to the endpoint under the right mount", () => {
    expect(connected.links.filter((link) => link.k === "http")).toEqual([{ a: "web/client.ts", b: "api/orders.ts", k: "http", w: 1, labels: ["POST /api/orders/:id/refund"] }]);
  });

  test("links a Java and Kotlin project's files through their imports", () => {
    const sources = {
      "app/src/main/kotlin/orders/OrderScreen.kt": "package com.shop.orders\n\nimport com.shop.billing.Invoice\nimport com.shop.orders.data.*\n\n@Composable\nfun OrderScreen() {}\n",
      "app/src/main/kotlin/orders/data/OrderRepository.kt": "package com.shop.orders.data\n\nclass OrderRepository\n",
      "billing/src/main/java/com/shop/billing/Invoice.java": "package com.shop.billing;\n\nimport com.stripe.model.Customer;\n\npublic class Invoice {}\n",
    };
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    const project = connect(files, resolverFor(files));
    expect(project.links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`.trim())).toEqual([
      "app/src/main/kotlin/orders/OrderScreen.kt > billing/src/main/java/com/shop/billing/Invoice.java Invoice",
      "app/src/main/kotlin/orders/OrderScreen.kt > app/src/main/kotlin/orders/data/OrderRepository.kt",
    ]);
    expect(project.files.find((file) => file.path.endsWith("Invoice.java")).packages).toEqual(["com.stripe"]);
  });

  test("links a Rust workspace's files through their modules and uses", () => {
    const sources = {
      "src/lib.rs": "pub mod orders;\nmod billing;\n",
      "src/orders.rs": "use crate::billing::charge;\nuse shop_core::Money;\nuse tokio::sync::mpsc;\n\n#[cfg(test)]\nmod tests {\n    use super::*;\n}\n",
      "src/billing.rs": "pub fn charge() {}\n",
      "crates/core/src/lib.rs": "pub struct Money;\n",
    };
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    const project = connect(files, resolverFor(files, { crates: [cargoCrateOf('[package]\nname = "shop"\n', ""), cargoCrateOf('[package]\nname = "shop-core"\n', "crates/core")] }));
    expect(project.links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`)).toEqual([
      "src/lib.rs > src/orders.rs orders",
      "src/lib.rs > src/billing.rs billing",
      "src/orders.rs > src/billing.rs charge",
      "src/orders.rs > crates/core/src/lib.rs Money",
    ]);
    expect(project.files.find((file) => file.path === "src/orders.rs").packages).toEqual(["tokio"]);
  });
});

describe("connect, in a Flutter app", () => {
  test("links a Flutter app's files through their imports, exports and parts", () => {
    const sources = {
      "lib/main.dart": "import 'package:flutter/material.dart';\nimport 'package:shop/screens/orders.dart';\n\nvoid main() => runApp(const OrdersScreen());\n",
      "lib/screens/orders.dart": "import '../models/order.dart' show Order;\nimport 'package:http/http.dart' as http;\npart 'orders.g.dart';\n\nclass OrdersScreen {}\n",
      "lib/screens/orders.g.dart": "part of 'orders.dart';\n",
      "lib/models/order.dart": "class Order {}\n",
      "test/order_test.dart": "import 'package:shop/models/order.dart';\nimport 'package:test/test.dart';\n\nvoid main() {\n  test('totals an order', () {});\n}\n",
    };
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    const project = connect(files, resolverFor(files, { dartPackages: [dartPackageOf("name: shop\n", "")] }));
    expect(project.links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`.trim())).toEqual([
      "lib/main.dart > lib/screens/orders.dart",
      "lib/screens/orders.dart > lib/models/order.dart Order",
      "lib/screens/orders.dart > lib/screens/orders.g.dart",
      "test/order_test.dart > lib/models/order.dart",
    ]);
    const byPath = Object.fromEntries(project.files.map((file) => [file.path, file]));
    expect(byPath["lib/main.dart"].packages).toEqual(["flutter"]);
    expect(byPath["lib/screens/orders.dart"].packages).toEqual(["http"]);
    expect(byPath["lib/screens/orders.dart"].defs).toEqual(["OrdersScreen"]);
    expect(byPath["test/order_test.dart"].tests).toEqual(["totals an order"]);
  });
});

describe("connect, in a .NET API", () => {
  test("links a .NET API's files through the names they write, none through a comment or a file's own name", () => {
    const sources = {
      "Shop.Api/Shop.Api.csproj": null,
      "Shop.Api/GlobalUsings.cs": "global using Shop.Api.Models;\n",
      "Shop.Api/Controllers/OrdersController.cs": "using Microsoft.AspNetCore.Mvc;\nusing Stripe;\n\nnamespace Shop.Api.Controllers;\n\n// Hands the work to Invoicing.\npublic class OrdersController : ControllerBase\n{\n    public Order Get(OrderService service) => service.Find();\n    private OrdersController Self => this;\n}\n",
      "Shop.Api/Models/Order.cs": "namespace Shop.Api.Models;\n\npublic partial record Order(int Id);\n",
      "Shop.Api/Models/Order.Totals.cs": "namespace Shop.Api.Models;\n\npublic partial record Order { public decimal Total => 0; }\n",
      "Shop.Api/Services/OrderService.cs": "namespace Shop.Api.Services\n{\n    public class OrderService { public Order Find() => new Order(1); }\n}\n",
      "Shop.Api/Services/Invoicing.cs": "namespace Shop.Api.Services;\npublic class Invoicing { }\n",
      "Shop.Tests/OrderServiceTests.cs": "using Shop.Api.Services;\nusing Xunit;\n\nnamespace Shop.Tests;\n\npublic class OrderServiceTests\n{\n    [Fact]\n    public void FindsAnOrder() => new OrderService().Find();\n}\n",
    };
    const files = Object.entries(sources).filter(([, text]) => text !== null).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    files.find((file) => file.path.endsWith("OrdersController.cs")).usings.push({ name: "Shop.Api.Services" });
    const project = connect(files, resolverFor(files, { csprojs: [csprojOf("<Project />", "Shop.Api"), csprojOf("<Project />", "Shop.Tests")] }));
    expect(project.links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`)).toEqual([
      "Shop.Api/Controllers/OrdersController.cs > Shop.Api/Models/Order.cs Order",
      "Shop.Api/Controllers/OrdersController.cs > Shop.Api/Models/Order.Totals.cs Order",
      "Shop.Api/Controllers/OrdersController.cs > Shop.Api/Services/OrderService.cs OrderService",
      "Shop.Api/Models/Order.cs > Shop.Api/Models/Order.Totals.cs Order",
      "Shop.Api/Models/Order.Totals.cs > Shop.Api/Models/Order.cs Order",
      "Shop.Api/Services/OrderService.cs > Shop.Api/Models/Order.cs Order",
      "Shop.Api/Services/OrderService.cs > Shop.Api/Models/Order.Totals.cs Order",
      "Shop.Tests/OrderServiceTests.cs > Shop.Api/Services/OrderService.cs OrderService",
    ]);
    const byPath = Object.fromEntries(project.files.map((file) => [file.path, file]));
    expect(byPath["Shop.Api/Controllers/OrdersController.cs"].packages).toEqual(["Microsoft.AspNetCore", "Stripe"]);
    expect(byPath["Shop.Tests/OrderServiceTests.cs"].packages).toEqual(["Xunit"]);
    expect(byPath["Shop.Tests/OrderServiceTests.cs"].tests).toEqual(["FindsAnOrder"]);
    expect(byPath["Shop.Api/Models/Order.cs"].defs).toEqual(["Order"]);
    expect(Object.keys(byPath["Shop.Api/Models/Order.cs"])).not.toContain("refs");
  });
});

describe("connect, in a Rails app", () => {
  test("links a Rails app's files through the names Rails loads them by, and its requires", () => {
    const sources = {
      "config/application.rb": 'require_relative "boot"\nrequire "rails/all"\n\nmodule Shop\n  class Application < Rails::Application\n  end\nend\n',
      "config/boot.rb": 'require "bundler/setup"\n',
      "app/controllers/application_controller.rb": "class ApplicationController < ActionController::Base\nend\n",
      "app/controllers/orders_controller.rb": "# Shows orders. Not the Refund flow.\nclass OrdersController < ApplicationController\n  def show\n    @order = Order.find(params[:id])\n    Orders::CheckoutService.new(@order).call\n  end\n\n  def self_link = OrdersController\nend\n",
      "app/models/order.rb": "class Order < ApplicationRecord\n  include Sluggable\nend\n",
      "app/models/application_record.rb": "class ApplicationRecord < ActiveRecord::Base\nend\n",
      "app/models/concerns/sluggable.rb": "module Sluggable\nend\n",
      "lib/shop/money.rb": "module Shop\n  class Money\n  end\nend\n",
      "app/models/refund.rb": "class Refund < ApplicationRecord\nend\n",
      "app/services/orders/checkout_service.rb": 'require "stripe"\n\nmodule Orders\n  class CheckoutService\n    def call = Stripe::Charge.create\n  end\nend\n',
      "spec/models/order_spec.rb": 'require "rails_helper"\n\nRSpec.describe Order do\n  it "has a slug" do\n  end\nend\n',
      "spec/rails_helper.rb": 'require "rspec/rails"\n',
    };
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    const project = connect(files, resolverFor(files));
    expect(project.links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`.trim())).toEqual([
      "config/application.rb > config/boot.rb",
      "app/controllers/orders_controller.rb > app/controllers/application_controller.rb ApplicationController",
      "app/controllers/orders_controller.rb > app/models/order.rb Order",
      "app/controllers/orders_controller.rb > app/services/orders/checkout_service.rb Orders::CheckoutService",
      "app/models/order.rb > app/models/application_record.rb ApplicationRecord",
      "app/models/order.rb > app/models/concerns/sluggable.rb Sluggable",
      "app/models/refund.rb > app/models/application_record.rb ApplicationRecord",
      "spec/models/order_spec.rb > spec/rails_helper.rb",
      "spec/models/order_spec.rb > app/models/order.rb Order",
    ]);
    const byPath = Object.fromEntries(project.files.map((file) => [file.path, file]));
    expect(byPath["app/services/orders/checkout_service.rb"].packages).toEqual(["stripe"]);
    expect(byPath["config/application.rb"].packages).toEqual(["rails"]);
    expect(byPath["config/boot.rb"].packages).toEqual([]);
    expect(byPath["spec/models/order_spec.rb"].tests).toEqual(["Order", "has a slug"]);
    expect(byPath["app/services/orders/checkout_service.rb"].defs).toEqual(["Orders", "Orders::CheckoutService"]);
  });
});

describe("connect, in a Phoenix app", () => {
  test("links a Phoenix app's files through full names, aliases, uses and the router's scopes", () => {
    const sources = {
      "lib/shop_web.ex": "defmodule ShopWeb do\n  def controller, do: quote(do: use Phoenix.Controller)\nend\n",
      "lib/shop_web/router.ex": 'defmodule ShopWeb.Router do\n  use ShopWeb, :router\n\n  scope "/", ShopWeb do\n    get "/orders/:id", OrderController, :show\n  end\nend\n',
      "lib/shop_web/controllers/order_controller.ex": "defmodule ShopWeb.OrderController do\n  use ShopWeb, :controller\n  alias Shop.Orders\n\n  # Shop.Refunds lives elsewhere\n  def show(conn, %{\"id\" => id}), do: render(conn, order: Orders.get!(id))\nend\n",
      "lib/shop/orders.ex": "defmodule Shop.Orders do\n  @moduledoc \"\"\"\n  Orders. See Shop.Refunds.\n  \"\"\"\n  import Ecto.Query\n  def get!(id), do: Shop.Repo.get!(%Shop.Orders.Order{}, id)\nend\n",
      "lib/shop/orders/order.ex": "defmodule Shop.Orders.Order do\n  use Ecto.Schema\nend\n",
      "lib/shop/refunds.ex": "defmodule Shop.Refunds do\nend\n",
      "lib/shop/repo.ex": "defmodule Shop.Repo do\n  use Ecto.Repo, otp_app: :shop\nend\n",
      "test/shop/orders_test.exs": 'defmodule Shop.OrdersTest do\n  use ExUnit.Case\n  test "gets an order" do\n    assert Shop.Orders.get!(1)\n  end\nend\n',
    };
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    const project = connect(files, resolverFor(files));
    expect(project.links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`.trim())).toEqual([
      "lib/shop_web/router.ex > lib/shop_web.ex ShopWeb",
      "lib/shop_web/router.ex > lib/shop_web/controllers/order_controller.ex OrderController",
      "lib/shop_web/controllers/order_controller.ex > lib/shop_web.ex",
      "lib/shop_web/controllers/order_controller.ex > lib/shop/orders.ex Orders",
      "lib/shop/orders.ex > lib/shop/repo.ex Shop.Repo",
      "lib/shop/orders.ex > lib/shop/orders/order.ex Shop.Orders.Order",
      "test/shop/orders_test.exs > lib/shop/orders.ex Shop.Orders",
    ]);
    const byPath = Object.fromEntries(project.files.map((file) => [file.path, file]));
    expect(byPath["lib/shop/orders.ex"].packages).toEqual(["Ecto"]);
    expect(byPath["lib/shop_web.ex"].packages).toEqual([]);
    expect(byPath["test/shop/orders_test.exs"].packages).toEqual([]);
    expect(byPath["test/shop/orders_test.exs"].tests).toEqual(["gets an order"]);
    expect(byPath["lib/shop/orders/order.ex"].defs).toEqual(["Shop.Orders.Order"]);
  });
});

describe("connect, in a Swift package", () => {
  test("links a SwiftPM package's files through its modules, its imports and its extensions", () => {
    const sources = {
      "Package.swift": '// swift-tools-version:5.9\nimport PackageDescription\n\nlet package = Package(name: "Shop")\n',
      "Sources/ShopCore/Order.swift": "import Foundation\n\npublic struct Order { public let lines: [Line] }\n",
      "Sources/ShopCore/Line.swift": "public struct Line {}\n",
      "Sources/ShopCore/Order+Totals.swift": "extension Order {\n    var total: Decimal { 0 }\n}\n",
      "Sources/ShopUI/OrderView.swift": "import SwiftUI\nimport ShopCore\nimport Kingfisher\n\n/// Shows a Refund too, one day.\nstruct OrderView: View {\n    let order: Order\n    var body: some View { OrderView.preview }\n}\n",
      "Tests/ShopCoreTests/OrderTests.swift": "import XCTest\n@testable import ShopCore\n\nfinal class OrderTests: XCTestCase {\n    func testTotal() { XCTAssertEqual(Order(lines: []).total, 0) }\n}\n",
      "Sources/ShopCore/Refund.swift": "struct Refund {}\n",
    };
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    const project = connect(files, resolverFor(files));
    expect(project.links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`.trim())).toEqual([
      "Sources/ShopCore/Order.swift > Sources/ShopCore/Line.swift Line",
      "Sources/ShopCore/Order+Totals.swift > Sources/ShopCore/Order.swift Order",
      "Sources/ShopUI/OrderView.swift > Sources/ShopCore/Order.swift Order",
      "Tests/ShopCoreTests/OrderTests.swift > Sources/ShopCore/Order.swift Order",
    ]);
    const byPath = Object.fromEntries(project.files.map((file) => [file.path, file]));
    expect(byPath["Sources/ShopUI/OrderView.swift"].packages).toEqual(["Kingfisher"]);
    expect(byPath["Package.swift"].packages).toEqual([]);
    expect(byPath["Tests/ShopCoreTests/OrderTests.swift"].packages).toEqual([]);
    expect(byPath["Tests/ShopCoreTests/OrderTests.swift"].tests).toEqual(["testTotal"]);
    expect(byPath["Sources/ShopCore/Order+Totals.swift"].defs).toEqual([]);
  });
});

describe("connect, names in a Java or Kotlin package", () => {
  const lines = (sources) => {
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    return connect(files, resolverFor(files)).links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`.trim());
  };

  test("links the types of one package that its files use with no import", () => {
    expect(lines({
      "src/main/java/com/shop/orders/OrderService.java": "package com.shop.orders;\n\nimport com.shop.billing.Invoice;\n\npublic class OrderService {\n    private final OrderRepository repository;\n    public Order find(long id) { return repository.byId(id); }\n    Invoice bill() { return null; }\n}\n",
      "src/main/java/com/shop/orders/OrderRepository.java": "package com.shop.orders;\n\npublic interface OrderRepository { Order byId(long id); }\n",
      "src/main/java/com/shop/orders/Order.java": "package com.shop.orders;\n\npublic record Order(long id) {}\n",
      "src/main/java/com/shop/billing/Invoice.java": "package com.shop.billing;\n\npublic class Invoice {}\n",
      "src/main/kotlin/com/shop/orders/OrderScreen.kt": "package com.shop.orders\n\nfun orderScreen(service: OrderService) = service.find(1)\n",
    })).toEqual([
      "src/main/java/com/shop/orders/OrderService.java > src/main/java/com/shop/billing/Invoice.java Invoice",
      "src/main/java/com/shop/orders/OrderService.java > src/main/java/com/shop/orders/OrderRepository.java OrderRepository",
      "src/main/java/com/shop/orders/OrderService.java > src/main/java/com/shop/orders/Order.java Order",
      "src/main/java/com/shop/orders/OrderRepository.java > src/main/java/com/shop/orders/Order.java Order",
      "src/main/kotlin/com/shop/orders/OrderScreen.kt > src/main/java/com/shop/orders/OrderService.java OrderService",
    ]);
  });

  test("links a small Spring app's controller, service, repository, entity and test, none through a comment", () => {
    const base = "src/main/java/org/shop/owner";
    expect(lines({
      [`${base}/OwnerController.java`]: "package org.shop.owner;\n\nimport org.springframework.web.bind.annotation.RestController;\n\n/** Lists owners; see VisitController for visits. */\n@RestController\nclass OwnerController {\n    private final OwnerService owners;\n    OwnerController(OwnerService owners) { this.owners = owners; }\n}\n",
      [`${base}/OwnerService.java`]: "package org.shop.owner;\n\nimport org.springframework.stereotype.Service;\n\n@Service\nclass OwnerService {\n    private final OwnerRepository repository;\n    Owner find(int id) { return repository.findById(id).orElseThrow(); }\n}\n",
      [`${base}/OwnerRepository.java`]: "package org.shop.owner;\n\nimport org.springframework.data.jpa.repository.JpaRepository;\n\ninterface OwnerRepository extends JpaRepository<Owner, Integer> {}\n",
      [`${base}/Owner.java`]: "package org.shop.owner;\n\nimport jakarta.persistence.Entity;\n\n@Entity\npublic class Owner {}\n",
      "src/main/java/org/shop/visit/VisitController.java": "package org.shop.visit;\n\nclass VisitController {}\n",
      "src/test/java/org/shop/owner/OwnerServiceTests.java": "package org.shop.owner;\n\nimport org.junit.jupiter.api.Test;\n\nclass OwnerServiceTests {\n    @Test\n    void findsAnOwner() { new OwnerService(null).find(1); }\n}\n",
    })).toEqual([
      `${base}/OwnerController.java > ${base}/OwnerService.java OwnerService`,
      `${base}/OwnerService.java > ${base}/OwnerRepository.java OwnerRepository`,
      `${base}/OwnerService.java > ${base}/Owner.java Owner`,
      `${base}/OwnerRepository.java > ${base}/Owner.java Owner`,
      `src/test/java/org/shop/owner/OwnerServiceTests.java > ${base}/OwnerService.java OwnerService`,
    ]);
  });

  test("links a small Android module's screen, view model, state and constants, and keeps a wildcard import as it was", () => {
    const base = "app/src/main/kotlin/com/shop/orders";
    expect(lines({
      [`${base}/OrderScreen.kt`]: "package com.shop.orders\n\nimport androidx.compose.runtime.Composable\nimport com.shop.orders.data.*\n\n@Composable\nfun OrderScreen(viewModel: OrderViewModel) {\n    when (val state = viewModel.state) { is OrderUiState.Loaded -> Text(\"${PAGE_SIZE}\") }\n}\n",
      [`${base}/OrderViewModel.kt`]: "package com.shop.orders\n\nimport androidx.lifecycle.ViewModel\nimport com.shop.orders.data.OrderRepository\n\nclass OrderViewModel(private val repository: OrderRepository) : ViewModel() {\n    val state: OrderUiState = OrderUiState.Loading\n}\n",
      [`${base}/OrderUiState.kt`]: "package com.shop.orders\n\nsealed interface OrderUiState {\n    data object Loading : OrderUiState\n    data class Loaded(val count: Int) : OrderUiState\n}\n",
      [`${base}/Constants.kt`]: "package com.shop.orders\n\nconst val PAGE_SIZE = 20\n",
      [`${base}/data/OrderRepository.kt`]: "package com.shop.orders.data\n\nclass OrderRepository\n",
    })).toEqual([
      `${base}/OrderScreen.kt > ${base}/data/OrderRepository.kt`,
      `${base}/OrderScreen.kt > ${base}/OrderViewModel.kt OrderViewModel`,
      `${base}/OrderScreen.kt > ${base}/OrderUiState.kt OrderUiState.Loaded`,
      `${base}/OrderScreen.kt > ${base}/Constants.kt PAGE_SIZE`,
      `${base}/OrderViewModel.kt > ${base}/data/OrderRepository.kt OrderRepository`,
      `${base}/OrderViewModel.kt > ${base}/OrderUiState.kt OrderUiState, OrderUiState.Loading`,
    ]);
  });

  test("links a wildcard import only to the files whose types the file writes, and to all of them when it writes none", () => {
    const data = "src/main/java/com/shop/orders/data";
    expect(lines({
      "src/main/java/com/shop/orders/OrderService.java": "package com.shop.orders;\n\nimport com.shop.orders.data.*;\n\npublic class OrderService {\n    private final OrderRepository repository;\n}\n",
      [`${data}/OrderRepository.java`]: "package com.shop.orders.data;\n\npublic interface OrderRepository {}\n",
      [`${data}/OrderEntity.java`]: "package com.shop.orders.data;\n\npublic class OrderEntity {}\n",
      [`${data}/OrderMapper.java`]: "package com.shop.orders.data;\n\npublic class OrderMapper {}\n",
      [`${data}/Migrations.java`]: "package com.shop.orders.data;\n\nclass Migrations {}\n",
      "src/main/kotlin/com/shop/orders/OrderScreen.kt": "package com.shop.orders\n\nimport com.shop.util.*\n\nfun orderScreen(total: Long) = total.asPrice()\n",
      "src/main/kotlin/com/shop/util/Prices.kt": "package com.shop.util\n\nfun Long.asPrice() = \"$this\"\n",
    })).toEqual([
      `src/main/java/com/shop/orders/OrderService.java > ${data}/OrderRepository.java OrderRepository`,
      "src/main/kotlin/com/shop/orders/OrderScreen.kt > src/main/kotlin/com/shop/util/Prices.kt",
    ]);
  });

  test("takes a name from an explicit import, then the file's own package, before a wildcard package", () => {
    expect(lines({
      "orders/Checkout.java": "package com.shop.orders;\n\nimport com.shop.billing.Invoice;\nimport com.shop.legacy.*;\n\nclass Checkout {\n    Invoice invoice;\n    Order order;\n    LegacyCart cart;\n}\n",
      "orders/Order.java": "package com.shop.orders;\n\nclass Order {}\n",
      "billing/Invoice.java": "package com.shop.billing;\n\npublic class Invoice {}\n",
      "legacy/Invoice.java": "package com.shop.legacy;\n\npublic class Invoice {}\n",
      "legacy/Order.java": "package com.shop.legacy;\n\npublic class Order {}\n",
      "legacy/LegacyCart.java": "package com.shop.legacy;\n\npublic class LegacyCart {}\n",
    })).toEqual([
      "orders/Checkout.java > billing/Invoice.java Invoice",
      "orders/Checkout.java > orders/Order.java Order",
      "orders/Checkout.java > legacy/LegacyCart.java LegacyCart",
    ]);
  });
});

describe("connect, a Rails app's associations", () => {
  const lines = (sources) => {
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    return connect(files, resolverFor(files)).links.map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`.trim()).filter((line) => !line.endsWith("ApplicationRecord"));
  };
  const app = { "config/application.rb": "module Shop\n  class Application < Rails::Application\n  end\nend\n", "app/models/application_record.rb": "class ApplicationRecord < ActiveRecord::Base\nend\n" };

  test("links each model to the models its associations name, once each", () => {
    expect(lines({
      ...app,
      "app/models/customer.rb": 'class Customer < ApplicationRecord\n  has_many :orders, dependent: :destroy\n  has_one :address\n  has_many :line_items, through: :orders\n  has_and_belongs_to_many :tags\n  has_many :invoices, class_name: "Billing::Invoice"\n  belongs_to :commentable, polymorphic: true\n  # has_many :refunds\n\n  def last_order = Order.last\nend\n',
      "app/models/order.rb": "class Order < ApplicationRecord\n  belongs_to :customer\n  has_many :line_items\nend\n",
      "app/models/address.rb": "class Address < ApplicationRecord\nend\n",
      "app/models/line_item.rb": "class LineItem < ApplicationRecord\nend\n",
      "app/models/tag.rb": "class Tag < ApplicationRecord\nend\n",
      "app/models/refund.rb": "class Refund < ApplicationRecord\nend\n",
      "app/models/billing/invoice.rb": "module Billing\n  class Invoice < ApplicationRecord\n  end\nend\n",
    })).toEqual([
      "app/models/customer.rb > app/models/billing/invoice.rb Billing::Invoice",
      "app/models/customer.rb > app/models/order.rb Order",
      "app/models/customer.rb > app/models/address.rb Address",
      "app/models/customer.rb > app/models/line_item.rb LineItem",
      "app/models/customer.rb > app/models/tag.rb Tag",
      "app/models/order.rb > app/models/customer.rb Customer",
      "app/models/order.rb > app/models/line_item.rb LineItem",
    ]);
  });

  test("looks an association's class up in the model's own module first, then at the top", () => {
    const models = {
      ...app,
      "app/models/billing/invoice.rb": "module Billing\n  class Invoice < ApplicationRecord\n    has_many :lines\n    belongs_to :customer\n  end\nend\n",
      "app/models/customer.rb": "class Customer < ApplicationRecord\nend\n",
      "app/models/line.rb": "class Line < ApplicationRecord\nend\n",
    };
    expect(lines({ ...models, "app/models/billing/line.rb": "module Billing\n  class Line < ApplicationRecord\n  end\nend\n" })).toEqual([
      "app/models/billing/invoice.rb > app/models/billing/line.rb Line",
      "app/models/billing/invoice.rb > app/models/customer.rb Customer",
    ]);
    expect(lines(models)).toEqual([
      "app/models/billing/invoice.rb > app/models/line.rb Line",
      "app/models/billing/invoice.rb > app/models/customer.rb Customer",
    ]);
  });

  test("draws no association line for a Ruby file outside a Rails app", () => {
    expect(lines({ "lib/shop/customer.rb": "class Customer\n  has_many :orders\nend\n", "lib/shop/order.rb": "class Order\nend\n" })).toEqual([]);
  });
});

describe("connect, a Rails app's routes", () => {
  const app = {
    "config/application.rb": "module Shop\n  class Application < Rails::Application\n  end\nend\n",
    "app/controllers/application_controller.rb": "class ApplicationController < ActionController::Base\nend\n",
  };
  const controller = (name, actions) => `class ${name} < ApplicationController\n${actions.map((action) => `  def ${action}\n  end\n`).join("")}end\n`;
  const project = (sources) => {
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    return connect(files, resolverFor(files));
  };
  const endpoints = (sources) => project(sources).routes.map((route) => `${route.m} ${route.p} ${route.file}:${route.line}`);
  const routing = (draw) => ({ ...app, "config/routes.rb": `Rails.application.routes.draw do\n${draw}end\n` });

  test("makes each route an endpoint of the controller that answers it, at its action, and links the routes to them", () => {
    const shop = project({
      ...routing('  resources :orders, only: [:index, :show, :create]\n  namespace :admin do\n    resources :reports, only: :index\n  end\n  get "/health", to: "health#show"\n  post "orders/:id/refund", to: "refunds#create"\n  root "home#index"\n'),
      "app/controllers/orders_controller.rb": controller("OrdersController", ["index", "show", "create"]),
      "app/controllers/admin/reports_controller.rb": "module Admin\n  class ReportsController < ApplicationController\n    def index\n    end\n  end\nend\n",
      "app/controllers/health_controller.rb": controller("HealthController", ["show"]),
      "app/controllers/refunds_controller.rb": controller("RefundsController", ["create"]),
      "app/controllers/home_controller.rb": controller("HomeController", ["index"]),
      "app/javascript/orders.js": "export const load = (id) => fetch(`/orders/${id}`);\nexport const refund = (id) => fetch(`/orders/${id}/refund`, { method: \"POST\" });\n",
    });
    expect(shop.routes.map((route) => `${route.m} ${route.p} ${route.file}:${route.line}`)).toEqual([
      "GET /orders app/controllers/orders_controller.rb:2",
      "POST /orders app/controllers/orders_controller.rb:6",
      "GET /orders/:id app/controllers/orders_controller.rb:4",
      "GET /admin/reports app/controllers/admin/reports_controller.rb:3",
      "GET /health app/controllers/health_controller.rb:2",
      "POST /orders/:id/refund app/controllers/refunds_controller.rb:2",
      "GET / app/controllers/home_controller.rb:2",
    ]);
    const links = shop.links.map((link) => `${link.k} ${link.a} > ${link.b} ${link.labels.join(", ")}`);
    expect(links.filter((line) => line.startsWith("http"))).toEqual([
      "http app/javascript/orders.js > app/controllers/orders_controller.rb GET /orders/:id",
      "http app/javascript/orders.js > app/controllers/refunds_controller.rb POST /orders/:id/refund",
    ]);
    expect(links.filter((line) => line.includes("config/routes.rb >"))).toEqual([
      "import config/routes.rb > app/controllers/orders_controller.rb OrdersController",
      "import config/routes.rb > app/controllers/admin/reports_controller.rb Admin::ReportsController",
      "import config/routes.rb > app/controllers/health_controller.rb HealthController",
      "import config/routes.rb > app/controllers/refunds_controller.rb RefundsController",
      "import config/routes.rb > app/controllers/home_controller.rb HomeController",
    ]);
    expect(shop.links.find((link) => link.b === "app/controllers/orders_controller.rb" && link.a === "config/routes.rb").w).toBe(1);
  });

  test("reads resources with except:, a singular resource, and resources nested with member and collection routes", () => {
    expect(endpoints(routing('  resources :orders, except: [:new, :edit, :destroy] do\n    member do\n      post :cancel\n    end\n    collection do\n      get :search\n    end\n    resources :items, only: :index\n  end\n  resource :profile, except: :destroy\n'))).toEqual([
      "GET /orders config/routes.rb:2",
      "POST /orders config/routes.rb:2",
      "GET /orders/:id config/routes.rb:2",
      "PATCH /orders/:id config/routes.rb:2",
      "PUT /orders/:id config/routes.rb:2",
      "POST /orders/:id/cancel config/routes.rb:4",
      "GET /orders/search config/routes.rb:7",
      "GET /orders/:order_id/items config/routes.rb:9",
      "GET /profile/new config/routes.rb:11",
      "POST /profile config/routes.rb:11",
      "GET /profile config/routes.rb:11",
      "GET /profile/edit config/routes.rb:11",
      "PATCH /profile config/routes.rb:11",
      "PUT /profile config/routes.rb:11",
    ]);
  });

  test("puts a scope's path before its routes and its module before their controllers", () => {
    expect(endpoints({
      ...routing('  scope "/api" do\n    get "status", to: "status#show"\n  end\n  scope module: :billing do\n    resources :invoices, only: :show\n  end\n'),
      "app/controllers/status_controller.rb": controller("StatusController", ["show"]),
      "app/controllers/billing/invoices_controller.rb": controller("Billing::InvoicesController", ["show"]),
    })).toEqual([
      "GET /api/status app/controllers/status_controller.rb:2",
      "GET /invoices/:id app/controllers/billing/invoices_controller.rb:2",
    ]);
  });

  test("keeps a route whose controller has no file on config/routes.rb, and one whose action has no def at the controller's first line", () => {
    const shop = project({ ...routing('  get "/gone", to: "gone#show"\n  get "/inherited", to: "home#show"\n'), "app/controllers/home_controller.rb": controller("HomeController", ["index"]) });
    expect(shop.routes.map((route) => `${route.m} ${route.p} ${route.file}:${route.line}`)).toEqual(["GET /gone config/routes.rb:2", "GET /inherited app/controllers/home_controller.rb:1"]);
    expect(shop.links.map((link) => `${link.a} > ${link.b}`)).toEqual(["config/routes.rb > app/controllers/home_controller.rb", "app/controllers/home_controller.rb > app/controllers/application_controller.rb"]);
  });

  test("makes each mounted engine an endpoint of config/routes.rb at its path, under its scope", () => {
    expect(endpoints(routing('  mount Sidekiq::Web => "/sidekiq"\n  mount ActionCable.server, at: "/cable"\n  mount Blog::Engine, :at => "/blog"\n  # mount Hidden::Engine, at: "/hidden"\n  scope "/admin" do\n    mount Flipper::UI.app(Flipper) => "/flipper"\n  end\n'))).toEqual([
      "ANY /sidekiq config/routes.rb:2",
      "ANY /cable config/routes.rb:3",
      "ANY /blog config/routes.rb:4",
      "ANY /admin/flipper config/routes.rb:7",
    ]);
    expect(endpoints({ "config/routes.rb": 'Rails.application.routes.draw do\n  mount Sidekiq::Web => "/sidekiq"\nend\n' })).toEqual([]);
  });

  test("sends a request to the mount its path starts with, unless an ordinary route answers it", () => {
    const shop = project({
      ...routing('  mount ActionCable.server, at: "/cable"\n  mount Blog::Engine, at: "/blog"\n  get "/blog/feed", to: "feeds#show"\n'),
      "app/controllers/feeds_controller.rb": controller("FeedsController", ["show"]),
      "app/javascript/live.js": 'fetch("/cable");\nfetch(`/blog/posts/${id}`, { method: "POST" });\nfetch("/blog/feed");\nfetch("/elsewhere/blog");\n',
    });
    expect(shop.links.filter((link) => link.k === "http").map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`)).toEqual([
      "app/javascript/live.js > config/routes.rb ANY /cable, POST /blog",
      "app/javascript/live.js > app/controllers/feeds_controller.rb GET /blog/feed",
    ]);
  });

  test("reads the routes a file draws in its place, under the namespace around the draw, and links through the drawn file", () => {
    const shop = project({
      ...routing('  draw(:api)\n  namespace :admin do\n    draw :admin\n  end\n  get "/health", to: "health#show"\n'),
      "config/routes/api.rb": "resources :orders, only: [:index, :show]\n",
      "config/routes/admin.rb": "resources :reports, only: :index\n",
      "app/controllers/health_controller.rb": controller("HealthController", ["show"]),
      "app/controllers/orders_controller.rb": controller("OrdersController", ["index", "show"]),
      "app/controllers/admin/reports_controller.rb": "module Admin\n  class ReportsController < ApplicationController\n    def index\n    end\n  end\nend\n",
    });
    expect(shop.routes.map((route) => `${route.m} ${route.p} ${route.file}:${route.line}`)).toEqual([
      "GET /health app/controllers/health_controller.rb:2",
      "GET /orders app/controllers/orders_controller.rb:2",
      "GET /orders/:id app/controllers/orders_controller.rb:4",
      "GET /admin/reports app/controllers/admin/reports_controller.rb:3",
    ]);
    expect(shop.links.filter((link) => link.a.startsWith("config/routes")).map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`)).toEqual([
      "config/routes.rb > config/routes/api.rb api",
      "config/routes.rb > config/routes/admin.rb admin",
      "config/routes.rb > app/controllers/health_controller.rb HealthController",
      "config/routes/api.rb > app/controllers/orders_controller.rb OrdersController",
      "config/routes/admin.rb > app/controllers/admin/reports_controller.rb Admin::ReportsController",
    ]);
  });

  test("follows a draw in a drawn file to config/routes/, keeps a drawn route with no controller file on its own file, and stops at a loop", () => {
    const shop = project({
      ...routing('  scope "/v2", module: :v2 do\n    draw :admin\n  end\n  # draw :hidden\n  draw :missing\n'),
      "config/routes/admin.rb": 'draw "admin/billing"\ndraw :admin\n',
      "config/routes/admin/billing.rb": 'get "/invoices", to: "invoices#index"\nget "/gone", to: "gone#show"\n',
      "config/routes/hidden.rb": 'get "/hidden", to: "invoices#index"\n',
      "app/controllers/v2/invoices_controller.rb": controller("V2::InvoicesController", ["index"]),
    });
    expect(shop.routes.map((route) => `${route.m} ${route.p} ${route.file}:${route.line}`)).toEqual([
      "GET /v2/invoices app/controllers/v2/invoices_controller.rb:2",
      "GET /v2/gone config/routes/admin/billing.rb:2",
    ]);
    expect(shop.links.filter((link) => link.a.startsWith("config/routes")).map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`)).toEqual([
      "config/routes.rb > config/routes/admin.rb admin",
      "config/routes/admin.rb > config/routes/admin/billing.rb admin/billing",
      "config/routes/admin/billing.rb > app/controllers/v2/invoices_controller.rb V2::InvoicesController",
    ]);
  });

  test("reads a file drawn inside a resources block as part of it, its member, collection and action routes on the resource's controller", () => {
    const actions = 'member do\n  post :cancel\nend\ncollection do\n  get :search\nend\nget :preview\nget :archive, on: :member\nresources :items, only: :index\n';
    const orders = controller("OrdersController", ["show", "cancel", "search", "preview", "archive"]);
    expect(endpoints({ ...routing("  resources :orders, only: :show do\n    draw :order_actions\n  end\n"), "config/routes/order_actions.rb": actions, "app/controllers/orders_controller.rb": orders })).toEqual([
      "GET /orders/:id app/controllers/orders_controller.rb:2",
      "POST /orders/:id/cancel app/controllers/orders_controller.rb:4",
      "GET /orders/search app/controllers/orders_controller.rb:6",
      "GET /orders/:order_id/preview app/controllers/orders_controller.rb:8",
      "GET /orders/:id/archive app/controllers/orders_controller.rb:10",
      "GET /orders/:order_id/items config/routes/order_actions.rb:9",
    ]);
    expect(endpoints({ ...routing("  namespace :admin do\n    resource :profile, only: :show do\n      draw :profile_actions\n    end\n  end\n"), "config/routes/profile_actions.rb": "member do\n  post :verify\nend\nget :card\n" })).toEqual([
      "GET /admin/profile config/routes.rb:3",
      "POST /admin/profile/verify config/routes/profile_actions.rb:2",
      "GET /admin/profile/card config/routes/profile_actions.rb:4",
    ]);
  });

  test("leaves out a drawn route that needs a resource when the draw is in none, and reads a file drawn both ways for each", () => {
    const shop = project({
      ...routing("  resources :orders, only: [] do\n    draw :shared\n  end\n  draw :shared\n"),
      "config/routes/shared.rb": 'get :preview\nmember do\n  post :cancel\nend\nget "notes", to: "notes#index"\n',
      "app/controllers/notes_controller.rb": controller("NotesController", ["index"]),
    });
    expect(shop.routes.map((route) => `${route.m} ${route.p} ${route.file}:${route.line}`)).toEqual([
      "GET /orders/:order_id/preview config/routes/shared.rb:1",
      "POST /orders/:id/cancel config/routes/shared.rb:3",
      "GET /orders/:order_id/notes app/controllers/notes_controller.rb:2",
      "GET /notes app/controllers/notes_controller.rb:2",
    ]);
    expect(shop.links.find((link) => link.a === "config/routes.rb" && link.b === "config/routes/shared.rb").w).toBe(2);
  });

  test("reads no route from a file under config/routes/ that nothing draws, or outside a Rails app", () => {
    expect(endpoints({ ...routing(""), "config/routes/api.rb": 'get "/orders", to: "orders#index"\n' })).toEqual([]);
    expect(endpoints({ "config/routes.rb": "Rails.application.routes.draw do\n  draw :api\nend\n", "config/routes/api.rb": 'get "/orders", to: "orders#index"\n' })).toEqual([]);
  });

  test("reads no route on a comment line, and none from a Ruby file outside a Rails app", () => {
    expect(endpoints(routing('  # get "/hidden", to: "home#show"\n  get "/shown", to: "home#show" # get "/also", to: "home#show"\n'))).toEqual(["GET /shown config/routes.rb:3"]);
    expect(endpoints({ "config/routes.rb": 'Rails.application.routes.draw do\n  get "/health", to: "health#show"\nend\n' })).toEqual([]);
  });
});

describe("scan, however large the project", () => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-scan-")));
  const write = (project, path, text) => {
    mkdirSync(join(work, project, path, ".."), { recursive: true });
    writeFileSync(join(work, project, path), text);
  };
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  test("reads every code file of a project with more than 6000 of them", async () => {
    for (let index = 0; index < 6100; index += 1) write("many", `src/part-${index % 50}/file-${index}.ts`, `export const value${index} = ${index};\n`);
    write("many", "src/index.ts", 'import { value6099 } from "./part-49/file-6099";\nexport default value6099;\n');
    const read = await scan(join(work, "many"));
    expect(read.files).toHaveLength(6101);
    expect(read.links.map((one) => `${one.a} > ${one.b}`)).toEqual(["src/index.ts > src/part-49/file-6099.ts"]);
  });

  test("reads a code file however big it is, with its imports", async () => {
    write("big", "src/tables.ts", `import { port } from "./port";\nexport const rows = [\n${"  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],\n".repeat(16000)}];\n`);
    write("big", "src/port.ts", "export const port = 1;\n");
    const read = await scan(join(work, "big"));
    const tables = read.files.find((file) => file.path === "src/tables.ts");
    expect(tables.loc).toBe(16004);
    expect(read.links.map((one) => `${one.a} > ${one.b}`)).toEqual(["src/tables.ts > src/port.ts"]);
  });

  test("reads a project's own .d.ts files, but not those a build writes", async () => {
    write("typed", "src/deck.ts", 'import type { Deck } from "../types";\nexport const deck: Deck = { cards: [] };\n');
    write("typed", "types/index.d.ts", "export interface Deck { cards: string[] }\n");
    write("typed", "dist/index.d.ts", "export declare const deck: unknown;\n");
    write("typed", "src/app.min.js", "var a=1;\n");
    const read = await scan(join(work, "typed"));
    expect(read.files.map((file) => file.path).sort()).toEqual(["src/deck.ts", "types/index.d.ts"]);
    expect(read.links.map((one) => `${one.a} > ${one.b}`)).toEqual(["src/deck.ts > types/index.d.ts"]);
  });

  test("leaves out a file with a code file's name that is not text", async () => {
    write("binary", "src/real.ts", "export const real = true;\n");
    write("binary", "src/packed.js", "\0\0\0binary");
    expect((await scan(join(work, "binary"))).files.map((file) => file.path)).toEqual(["src/real.ts"]);
  });
});
