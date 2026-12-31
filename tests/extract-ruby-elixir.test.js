import { describe, expect, test } from "bun:test";
import { extract } from "../draw/extract.js";
import { singularOf } from "../draw/extract/inflect.js";

describe("extract", () => {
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
    expect(found.refs).toEqual(expect.arrayContaining(["Order", "Address", "LineItem", "Tag", "Billing::Invoice", "::Memo", "Account"]));
    for (const name of ["Commentable", "Refund", "Coupon", "Invoice", "Note"]) expect(found.refs).not.toContain(name);
  });

  test("makes the plural names of models singular, as Rails does for the usual ones", () => {
    const plurals = ["orders", "line_items", "categories", "addresses", "boxes", "statuses", "people", "children", "matches", "wishes", "quizzes", "knives", "halves", "archives", "heroes", "shoes", "movies", "news", "equipment", "buses", "analyses", "user_profiles", "status"];
    expect(plurals.map(singularOf)).toEqual(["order", "line_item", "category", "address", "box", "status", "person", "child", "match", "wish", "quiz", "knife", "half", "archive", "hero", "shoe", "movie", "news", "equipment", "bus", "analysis", "user_profile", "status"]);
  });
});
