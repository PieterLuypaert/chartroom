import { describe, expect, test } from "bun:test";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";
import { csprojOf } from "../draw/resolve/csharp.js";
import { dartPackageOf } from "../draw/resolve/dart.js";
import { cargoCrateOf } from "../draw/resolve/rust.js";
import { connect } from "../draw/connect.js";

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
