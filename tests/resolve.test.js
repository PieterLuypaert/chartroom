import { describe, expect, test } from "bun:test";
import { resolverFor } from "../draw/resolve.js";
import { csprojOf } from "../draw/resolve/csharp.js";
import { dartPackageOf } from "../draw/resolve/dart.js";
import { endpointFor } from "../draw/resolve/endpoints.js";
import { aliasesOf, withoutComments } from "../draw/resolve/js.js";
import { packageOf } from "../draw/resolve/packages.js";
import { psr4Of } from "../draw/resolve/php.js";
import { cargoCrateOf } from "../draw/resolve/rust.js";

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
