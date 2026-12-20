import { describe, expect, test } from "bun:test";
import { extract } from "../draw/extract.js";

describe("extract", () => {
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
});
