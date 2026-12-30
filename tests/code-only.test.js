import { describe, expect, test } from "bun:test";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";

const Q = '"""';
const CLASSES = ["Order", "Customer", "Invoice", "Refund", "Receipt", "Ledger", "Basket", "Coupon"];
const APPS = {
  swift: { home: { "Package.swift": "" }, at: (name) => `Sources/Shop/${name}.swift`, declare: (name) => `struct ${name} {}\n` },
  ruby: { home: { "config/application.rb": "" }, at: (name) => `app/models/${name.toLowerCase()}.rb`, declare: (name) => `class ${name}\nend\n` },
  csharp: { home: {}, at: (name) => `Shop/${name}.cs`, declare: (name) => `namespace Shop;\npublic class ${name} { }\n`, before: "namespace Shop;\n" },
  java: { home: {}, at: (name) => `src/com/shop/${name}.java`, declare: (name) => `package com.shop;\npublic class ${name} { }\n`, before: "package com.shop;\n" },
  kotlin: { home: {}, at: (name) => `src/com/shop/${name}.kt`, declare: (name) => `package com.shop\nclass ${name}\n`, before: "package com.shop\n" },
  elixir: { home: {}, at: (name) => `lib/${name.toLowerCase()}.ex`, declare: (name) => `defmodule ${name} do\nend\n` },
};
const usedBy = (lang, code) => {
  const { home, at, declare, before = "" } = APPS[lang];
  const sources = { ...home, ...Object.fromEntries(CLASSES.map((name) => [at(name), declare(name)])), [at("Using")]: `${before}${code}\n` };
  const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
  const lines = connect(files, resolverFor(files)).links.filter((link) => link.a === at("Using")).map((link) => link.b);
  return CLASSES.filter((name) => lines.includes(at(name)));
};

describe("a class named in a text or a comment", () => {
  const SILENT = {
    swift: ['Text("Order")', 'Button("Cancel Order") { go() } // Refund later', "/* Invoice */ let a = 1", `let help = ${Q}\n  Order "Customer" Invoice\n  ${Q}`, 'let raw = #"Order \\(Customer) "Invoice""#', 'let q = "a \\" Order"', "/*\n Order\n*/"],
    ruby: ['redirect_to root_path, notice: "On its way to the Customer"', "save # Invoice comes later", "puts 'Order'", "sql = <<~SQL\n  select 'x' from Order\n  -- it's Refund\nSQL\n", "sql = <<-'EOS'.strip\n  Order #{Customer.x}\n  EOS\n", "names = %w[Order Customer]", "=begin\nOrder\n=end\n", "x = 1\n__END__\nOrder\n", "a = \"b \\\" Order\"", "f(<<~A, <<~B)\n  Order\nA\n  Invoice\nB\n", "t = %q(Order (Refund) Invoice)", "ok if a =~ /^Order \"Refund\"/ || a =~ %r{Invoice/x}"],
    csharp: ['return NotFound("No order for this Customer");', "Save(); /* Order */ // Invoice", 'var a = @"C:\\Order\\"; var b = "Refund";', 'var c = $"Order {{Customer}}";', `var d = ${Q}\n  Order "x" Invoice\n  ${Q};`, "var e = '\"'; // Order", 'var f = @"say ""Order"" now";'],
    java: ['throw new ApiException("Order: Invoice missing");', "save(); // Order", "/* Order */ int a;", `String s = ${Q}\n  Order "x" Invoice\n  ${Q};`, "char c = '\"'; // Order", 'String t = "a \\" Order";'],
    kotlin: ['error("Order missing")', "save() // Order", `val s = ${Q}\n  Order "x" Invoice\n  ${Q}`, "fun `Order is cancelled by the Customer`() = Unit", 'val t = "$name Order"'],
    elixir: ['Logger.info("Order sent")', "save() # Order", `@text ${Q}\n  Order "x" Invoice\n  ${Q}`, "x = ~s(Order Customer)", "y = ~w(\n  Order\n  Refund\n)a", "z = 'Order'", "q = ?\" # Order", "r = ~r/Order \"/"],
  };
  for (const [lang, codes] of Object.entries(SILENT)) {
    test(`draws no line in ${lang}, and the code after it still does`, () => {
      for (const code of codes) {
        expect([code, usedBy(lang, code)]).toEqual([code, []]);
        if (!/__END__/.test(code)) expect([code, usedBy(lang, `${code}\nBasket.open("Order")\nCoupon.use('x')`)]).toEqual([code, ["Basket", "Coupon"]]);
      }
    });
  }

  const HOLES = {
    swift: ['Text("Order \\(Customer.name(for: "Invoice")) and \\(Refund.total)")', `let a = ${Q}\n  Order\n  \\(Customer.name) "\\(Refund.total)"\n  ${Q}`, 'let b = #"Order \\#(Customer.name) \\(Invoice) \\#(Refund.total)"#'],
    ruby: ['puts "Order #{Customer.name("Invoice")} #{Refund.total}"', "a = <<~TEXT\n  Order #{Customer.name}\n  it's #{Refund.total}\nTEXT\n", "b = `echo Order #{Customer.name} #{Refund.total}`", 'c = "Order #{[1].map { |x| Customer.of(x) }} #{Refund.total}"', "d = %Q[Order #{Customer.name} #{Refund.total}]", "e = /Order #{Customer.name}/ || %r{#{Refund.total}}"],
    csharp: ['var a = $"Order {Customer.Name("Invoice")} {Refund.Total:N2}";', 'var b = $@"Order \\ {Customer.Name} ""Invoice"" {Refund.Total}";', `var c = $$${Q}\n  Order {Invoice} {{Customer.Name}}\n  {{Refund.Total}}\n  ${Q};`],
    kotlin: ['val a = "Order ${Customer.name("Invoice")} ${Refund.total}"', `val b = ${Q}\n  Order \${Customer.name}\n  \${listOf(1).map { Refund.of(it) }}\n  ${Q}`],
    elixir: ['a = "Order #{Customer.name("Invoice")} #{Refund.total()}"', `b = ${Q}\nOrder #{Customer.name()}\n#{Refund.total()}\n${Q}`, "c = ~s(Order #{Customer.name} #{Refund.total})"],
  };
  for (const [lang, codes] of Object.entries(HOLES)) {
    test(`still draws one in ${lang} when it is code inside the text`, () => {
      for (const code of codes) expect([code, usedBy(lang, code)]).toEqual([code, ["Customer", "Refund"]]);
    });
  }
});

describe("code beside quotes that open no text", () => {
  test("is still read", () => {
    const cases = {
      ruby: ['a.gsub(/"/, Order.quote)\nCustomer.find(1)', "a.split(/#/) { Order.new }\nCustomer.x", "x = \"one\n  two\"\nCustomer.new(Order)", "a << Order\nclass << self\n  Customer.x\nend", "x = 5 % Order.size\ny = Customer.w", 'link_to "it\'s", Order\nCustomer.go "don\'t"'],
      elixir: ['String.split(a, ~r/["\']/)\nOrder.x()\nCustomer.y()', '~H"""\n<Order.row label="Refunds" />\n{Customer.name(@one)}\n"""'],
      java: ["int a = b / Order.SIZE; // it's\nCustomer c;", "/* it's */ Order o = Customer.first();"],
      swift: ["let a = b / Order.size // it's \"\nlet c = Customer()", "#if DEBUG\nlet a = Order()\n#endif\nlet b = Customer()"],
      csharp: ["#region Don't\nvar a = new Order();\n#endregion\nCustomer c;"],
      kotlin: ["val a = 'x'; val b = '\\''; Order.x()\nCustomer.y()"],
    };
    for (const [lang, codes] of Object.entries(cases)) for (const code of codes) expect([lang, code, usedBy(lang, code)]).toEqual([lang, code, ["Order", "Customer"]]);
  });

  test("a class_name: in a text still names its class in Rails, on the next line too, and class: in a factory", () => {
    expect(usedBy("ruby", 'class Shop\n  has_many :lines,\n    class_name: "Order",\n    dependent: :destroy\n  belongs_to :who, class_name: "::Customer"\n  # has_one :x, class_name: "Refund"\nend')).toEqual(["Order", "Customer"]);
    expect(usedBy("ruby", "FactoryBot.define do\n  factory :big_order, class: 'Order' do\n    name { 'Customer' }\n  end\nend")).toEqual(["Order"]);
  });

  test("and texts that are never closed take no longer than others", () => {
    const shapes = { ruby: '"a #{', swift: '"a \\(', kotlin: '"a ${', csharp: '$"a {', elixir: '"a #{' };
    for (const [lang, shape] of Object.entries(shapes)) for (const code of [shape.repeat(2000), `${shape}\n`.repeat(2000), "<<~A ".repeat(2000), '"""'.repeat(2001)]) {
      const start = performance.now();
      usedBy(lang, code);
      expect([lang, code.slice(0, 12), performance.now() - start < 300]).toEqual([lang, code.slice(0, 12), true]);
    }
  });
});
