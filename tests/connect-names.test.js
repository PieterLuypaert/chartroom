import { describe, expect, test } from "bun:test";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";
import { csprojOf } from "../draw/resolve/csharp.js";

const linesOf = (sources, repoOf = () => "") => {
  const isProject = (path) => path.endsWith(".csproj");
  const files = Object.entries(sources).filter(([path]) => !isProject(path)).map(([path, text]) => ({ path, repo: repoOf(path), ...extract(path, text) }));
  const csprojs = Object.entries(sources).filter(([path]) => isProject(path)).map(([path, text]) => csprojOf(text, path.slice(0, path.lastIndexOf("/"))));
  return connect(files, resolverFor(files, { csprojs })).links.map((link) => `${link.a} > ${link.b}`).sort();
};

describe("two apps in one folder that share class names", () => {
  const laravel = (app, own) => ({
    [`${app}/app/Http/Controllers/Controller.php`]: "<?php\nnamespace App\\Http\\Controllers;\nabstract class Controller {}\n",
    [`${app}/app/Http/Controllers/${own}Controller.php`]: `<?php\nnamespace App\\Http\\Controllers;\nclass ${own}Controller extends Controller { public function all() { return \\App\\Models\\User::all(); } }\n`,
    [`${app}/app/Models/User.php`]: "<?php\nnamespace App\\Models;\nclass User { public static function all() { return new User(); } }\n",
    [`${app}/app/Models/${own}.php`]: `<?php\nnamespace App\\Models;\nclass ${own} { public function user() { return $this->belongsTo(User::class); } }\n`,
  });
  const rails = (app, own) => ({
    [`${app}/config/application.rb`]: `module ${own}s\n  class Application < Rails::Application\n  end\nend\n`,
    [`${app}/app/controllers/application_controller.rb`]: "class ApplicationController < ActionController::Base\nend\n",
    [`${app}/app/controllers/${own.toLowerCase()}s_controller.rb`]: `class ${own}sController < ApplicationController\n  def index\n    User.all\n  end\nend\n`,
    [`${app}/app/models/user.rb`]: "class User < ApplicationRecord\n  def self.all = User.new\nend\n",
  });
  const jvm = (app, own, ext) => ({
    [`${app}/src/main/${ext}/com/shop/common/ApiException.${ext}`]: ext === "kt" ? "package com.shop.common\nclass ApiException(m: String) : RuntimeException(m)\n" : "package com.shop.common;\npublic class ApiException extends RuntimeException { ApiException self() { return new ApiException(); } }\n",
    [`${app}/src/main/${ext}/com/shop/common/Money.${ext}`]: ext === "kt" ? "package com.shop.common\nfun money(cents: Int) = throw ApiException(\"no\")\n" : "package com.shop.common;\npublic class Money { void no() { throw new ApiException(); } }\n",
    [`${app}/src/main/${ext}/com/shop/${own}Service.${ext}`]: ext === "kt" ? `package com.shop\nimport com.shop.common.ApiException\nclass ${own}Service { fun fail() { throw ApiException("no") } }\n` : `package com.shop;\nimport com.shop.common.ApiException;\npublic class ${own}Service { void fail() { throw new ApiException(); } }\n`,
    [`${app}/src/main/${ext}/com/shop/${own}Job.${ext}`]: ext === "kt" ? "package com.shop\nimport com.shop.common.*\nval price = money(3)\n" : `package com.shop;\nimport com.shop.common.*;\npublic class ${own}Job { Money price; }\n`,
  });
  const net = (app, own) => ({
    [`src/${app}/${app}.csproj`]: "<Project />",
    [`src/${app}/Models/User.cs`]: "namespace Shop.Models;\npublic partial class User { }\n",
    [`src/${app}/Generated/User.cs`]: "namespace Shop.Models;\npublic partial class User { }\n",
    [`src/${app}/${own}Controller.cs`]: `using Shop.Models;\nnamespace Shop.Api;\npublic class ${own}Controller { User Get() => new User(); }\n`,
    [`src/${app}/Program.cs`]: "public partial class Program { }\n",
    [`tests/${app}.Tests/${app}.Tests.csproj`]: `<Project><ItemGroup><ProjectReference Include="..\\..\\src\\${app}\\${app}.csproj" /></ItemGroup></Project>`,
    [`tests/${app}.Tests/ApiFactory.cs`]: "namespace Shop.Tests;\npublic class ApiFactory : WebApplicationFactory<Program> { }\n",
  });
  const swift = (app, own) => ({
    [`${app}/ContentView.swift`]: "struct ContentView: View { var body: some View { Row() } }\n",
    [`${app}/Views/Row.swift`]: "struct Row: View {}\n",
    [`${app}/${own}App.swift`]: `@main\nstruct ${own}App: App { var body: some Scene { WindowGroup { ContentView() } } }\n`,
  });
  const APPS = {
    PHP: [laravel, "shop", "admin"], Rails: [rails, "shop", "admin"], Java: [(app, own) => jvm(app, own, "java"), "orders-service", "billing-service"], Kotlin: [(app, own) => jvm(app, own, "kt"), "orders-service", "billing-service"],
    ".NET": [net, "Orders.Api", "Billing.Api"], Swift: [swift, "Shop", "Shop Watch App"],
  };

  for (const [name, [app, first, second]] of Object.entries(APPS)) {
    test(`keep their lines to themselves in ${name}, as one repository and as two`, () => {
      const alone = [...linesOf(app(first, "Order")), ...linesOf(app(second, "Report"))].sort();
      expect(alone.length).toBeGreaterThan(3);
      const both = { ...app(first, "Order"), ...app(second, "Report") };
      expect(linesOf(both)).toEqual(alone);
      expect(linesOf(both, (path) => path.split("/")[0])).toEqual(alone);
    });
  }

  test("still get a line to a class that only the other one has", () => {
    const only = {
      "shop/app/Order.php": "<?php\nnamespace App;\nclass Order extends Base {}\n", "core/src/Base.php": "<?php\nnamespace App;\nclass Base {}\n",
      "shop/config/application.rb": "", "shop/app/models/order.rb": "class Order < Shared::Base\nend\n", "core/lib/base.rb": "module Shared\n  class Base\n  end\nend\n", "shop/app/models/shared/price.rb": "module Shared\n  class Price\n  end\nend\n",
      "orders/src/Order.java": "package com.shop;\npublic class Order extends Base { }\n", "core/src/Base.java": "package com.shop;\npublic class Base { }\n",
      "Orders/Orders.csproj": "<Project />", "Orders/Order.cs": "public class Order : Base { }\n", "Core/Core.csproj": "<Project />", "Core/Base.cs": "public class Base { }\n",
      "Shop/Order.swift": "class Order: Base {}\n", "Core/Base.swift": "class Base {}\n",
    };
    expect(linesOf(only)).toEqual(["Orders/Order.cs > Core/Base.cs", "Shop/Order.swift > Core/Base.swift", "orders/src/Order.java > core/src/Base.java", "shop/app/Order.php > core/src/Base.php", "shop/app/models/order.rb > core/lib/base.rb"]);
  });

  test("of which neither is nearer give a line to each", () => {
    const views = { "Shop/ContentView.swift": "struct ContentView {}\n", "Watch/ContentView.swift": "struct ContentView {}\n", "Shared/Root.swift": "let root = ContentView()\n" };
    expect(linesOf(views)).toEqual(["Shared/Root.swift > Shop/ContentView.swift", "Shared/Root.swift > Watch/ContentView.swift"]);
  });
});

describe("a Phoenix router", () => {
  const controller = (name) => ({ [`lib/shop_web/controllers/${name.toLowerCase().replaceAll(".", "/")}.ex`]: `defmodule ShopWeb.${name} do\nend\n` });
  const APP = { ...controller("OrderController"), ...controller("PageController"), ...controller("Admin.OrderController"), ...controller("Admin.StatsController"), ...controller("Admin.V2.OrderController"), "lib/shop_web/auth.ex": "defmodule ShopWeb.Auth do\nend\n", "lib/plug.ex": "defmodule OwnPlug do\nend\n" };
  const linesFrom = (body) => linesOf({ ...APP, "lib/shop_web/router.ex": `defmodule ShopWeb.Router do\n${body}end\n` }).map((line) => line.replace(/^.*> lib\/(shop_web\/(controllers\/)?)?/, ""));

  test("leads a controller's name to the scope it is written in", () => {
    const shop = '  scope "/", ShopWeb do\n    pipe_through :browser\n    resources "/orders", OrderController\n    get "/", PageController, :home\n  end\n';
    const admin = '  scope "/admin", ShopWeb.Admin, as: :admin do\n    plug OwnPlug\n    on_mount ShopWeb.Auth\n    resources "/orders", OrderController\n  end\n';
    expect(linesFrom(shop + admin)).toEqual(["plug.ex", "auth.ex", "admin/ordercontroller.ex", "ordercontroller.ex", "pagecontroller.ex"]);
    expect(linesFrom(admin)).toEqual(["plug.ex", "auth.ex", "admin/ordercontroller.ex"]);
    expect(linesFrom(shop)).toEqual(["ordercontroller.ex", "pagecontroller.ex"]);
  });

  test("puts the module of a scope inside another after that one's, and reads alias:", () => {
    const nested = '  scope "/", ShopWeb do\n    scope "/admin", Admin do\n      get "/stats", StatsController, :index\n      scope "/v2" do\n        scope path: "/x", alias: V2 do\n          resources "/orders", OrderController\n        end\n      end\n    end\n    get "/", PageController, :home\n  end\n';
    expect(linesFrom(nested)).toEqual(["admin/statscontroller.ex", "admin/v2/ordercontroller.ex", "pagecontroller.ex"]);
    expect(linesFrom('  scope "/admin",\n        ShopWeb.Admin,\n        as: :admin do\n    get "/orders", OrderController, :index\n  end\n')).toEqual(["admin/ordercontroller.ex"]);
  });
});

test("a PHP file has the same lines with Windows line ends, after a text on more lines too", () => {
  const mailer = "<?php\nnamespace App;\nclass Mailer extends BaseMailer {\n  function send() {\n    $text = <<<HTML\n      <p>Here's your order</p>\n      HTML;\n    $more = <<<'TEXT'\n      It's a Refund\n      TEXT;\n    return Template::fill(new Order(), $text);\n  }\n}\n";
  const names = ["BaseMailer", "Order", "Template", "Refund"];
  const lines = (text) => linesOf({ "src/Mailer.php": text, ...Object.fromEntries(names.map((name) => [`src/${name}.php`, `<?php\nnamespace App;\nclass ${name} {}\n`])) });
  expect(lines(mailer)).toEqual(["BaseMailer", "Order", "Template"].map((name) => `src/Mailer.php > src/${name}.php`));
  expect(lines(mailer.replaceAll("\n", "\r\n"))).toEqual(lines(mailer));
});

test("a Kotlin import of what a file declares for every platform leads to that file, and one on a platform to its own", () => {
  const platform = (set, word) => `shared/src/${set}/kotlin/com/shop/platform/${word}.kt`;
  const lines = linesOf({
    [platform("androidMain", "Platform.android")]: "package com.shop.platform\nactual fun getPlatform() = 1\n",
    [platform("commonMain", "Platform")]: "package com.shop.platform\nexpect fun getPlatform(): Int\n",
    "shared/src/commonMain/kotlin/com/shop/Greeting.kt": "package com.shop\nimport com.shop.platform.getPlatform\nval greeting = getPlatform()\n",
    "shared/src/androidMain/kotlin/com/shop/Main.kt": "package com.shop\nimport com.shop.platform.getPlatform\nval main = getPlatform()\n",
  });
  expect(lines).toEqual([`shared/src/androidMain/kotlin/com/shop/Main.kt > ${platform("androidMain", "Platform.android")}`, `shared/src/commonMain/kotlin/com/shop/Greeting.kt > ${platform("commonMain", "Platform")}`]);
});

describe("a C# attribute", () => {
  const csproj = { csprojs: [csprojOf("<Project />", "Shop")] };
  const usedIn = (code, more = {}) => {
    const sources = { "Shop/AuditedAttribute.cs": "namespace Shop;\npublic class AuditedAttribute : Attribute { }\n", "Shop/OrdersAttribute.cs": "namespace Shop;\npublic class OrdersAttribute : Attribute { }\n", "Shop/Order.cs": "namespace Shop;\npublic class Order { }\n", ...more, "Shop/Ports.cs": `namespace Shop;\n${code}\n` };
    const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
    return connect(files, resolverFor(files, csproj)).links.filter((link) => link.a === "Shop/Ports.cs").map((link) => `${link.b.slice(5, -3)} ${link.labels.join(", ")}`);
  };

  test("leads to its class by the short name, wherever it stands and whatever is beside it", () => {
    for (const code of [
      "[Audited]\npublic class Ports { }", "[Audited(\"orders, [all]\")]\npublic class Ports { }", "[Serializable, Audited(new[] { 1, 2 })]\npublic class Ports { }", "[Serializable] [Audited] public class Ports { }",
      "public class Ports {\n  [HttpGet(\"/x\")]\n  [Audited] // every call\n  public int Get() => 1;\n}", "public class Ports { public void Add([Audited] int id, [FromQuery] int page) { } }", "[assembly: Audited]\nclass Ports { }", "class Ports<[Audited] T> { }", "enum Ports { [Audited] Open }",
    ]) expect([code, usedIn(code)]).toEqual([code, ["AuditedAttribute Audited"]]);
    expect(usedIn("[AuditedAttribute]\npublic class Ports { }")).toEqual(["AuditedAttribute AuditedAttribute"]);
    expect(usedIn("[Audited(typeof(Order))]\npublic class Ports { }")).toEqual(["AuditedAttribute Audited", "Order Order"]);
  });

  test("leads to the class of that very name when none ends in Attribute, and past it when one does", () => {
    const mark = { "Shop/Audited.cs": "namespace Shop;\npublic class Audited : Attribute { }\n" };
    expect(usedIn("[Audited]\npublic class Ports { }", mark)).toEqual(["AuditedAttribute Audited"]);
    expect(usedIn("[Audited]\npublic class Ports { }", { ...mark, "Shop/AuditedAttribute.cs": "" })).toEqual(["Audited Audited"]);
  });

  test("is not taken from a list, an index or a pattern", () => {
    for (const code of ["x = [Orders];", "Use([Orders], [Orders]);", "y = all[Orders];", "return [Orders];", "z = new() { [Orders] = 1, [Orders] = 2 };", "w = x switch { [Orders] when y => 1, _ => 2 };"]) expect([code, usedIn(`class Ports { void Run() { ${code} } }`)]).toEqual([code, []]);
  });
});
