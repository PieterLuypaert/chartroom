import { describe, expect, test } from "bun:test";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";
import { connect } from "../draw/connect.js";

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

  test("leads a name that starts with two colons to the class at the top, past one in the module around it", () => {
    const models = { ...app, "app/models/order.rb": "class Order < ApplicationRecord\nend\n", "app/models/billing/order.rb": "module Billing\n  class Order < ApplicationRecord\n  end\nend\n" };
    const uses = (code) => lines({ ...models, "app/services/billing/charge.rb": `module Billing\n  class Charge\n    ${code}\n  end\nend\n` }).filter((line) => line.startsWith("app/services"));
    const [top, own] = ["app/services/billing/charge.rb > app/models/order.rb Order", "app/services/billing/charge.rb > app/models/billing/order.rb Order"];
    for (const code of ["def run(id) = ::Order.find(id)", "belongs_to :buy, class_name: '::Order'", "KINDS = [::Order].freeze", "class Late < ::Order; end"]) expect([code, uses(code)]).toEqual([code, [top]]);
    for (const code of ["def run(id) = Order.find(id)", "belongs_to :buy, class_name: 'Order'"]) expect([code, uses(code)]).toEqual([code, [own]]);
    expect(uses("def run(id) = Billing::Order.find(id)")).toEqual([own.replace(/Order$/, "Billing::Order")]);
    expect([uses("attr_reader :order, :Order"), uses("x = ::Missing"), uses("# ::Order")]).toEqual([[], [], []]);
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

  test("takes the names and texts before a scope's options for its path, as Rails does", () => {
    const orders = "    get '/orders', to: 'orders#index'\n  end\n";
    const files = { "app/controllers/orders_controller.rb": controller("OrdersController", ["index"]), "app/controllers/api/orders_controller.rb": controller("Api::OrdersController", ["index"]) };
    const at = (scope) => endpoints({ ...routing(`  ${scope} do\n${orders}`), ...files }).map((line) => line.replace(/^GET | app\/controllers|_controller.rb:2$/g, ""));
    for (const scope of ["scope :api", "scope '/api'", "scope(:api)", "scope path: :api", "scope :api, path: 'no'", "scope :api, constraints: { id: /\\d{3}/ }", "scope 'api', format: false"]) expect([scope, at(scope)]).toEqual([scope, ["/api/orders/orders"]]);
    expect([at("scope :api, :v1"), at("scope 'api', ':locale', as: :x"), at("scope :api, module: :api"), at("scope '(:locale)', locale: /en|nl/")]).toEqual([["/api/v1/orders/orders"], ["/api/:locale/orders/orders"], ["/api/orders/api/orders"], ["/orders/orders"]]);
    for (const scope of ["scope module: :api", "scope :module => :api", "scope(:module => 'api')"]) expect([scope, at(scope)]).toEqual([scope, ["/orders/api/orders"]]);
    const two = project({ ...routing("  scope :api do\n    get '/orders', to: 'orders#index'\n  end\n  get '/orders', to: 'api/orders#index'\n"), ...files, "web.js": "fetch('/api/orders');\n" });
    expect(two.links.filter((link) => link.k === "http").map((link) => link.b)).toEqual(["app/controllers/orders_controller.rb"]);
  });

  test("leads a resource to the controller of its plural name, also when it is plural already", () => {
    const controllers = ["settings", "relationships", "statuses", "addresses", "profiles", "identities", "people", "news", "media", "domain_blocks"];
    const files = Object.fromEntries(controllers.map((name) => [`app/controllers/${name}_controller.rb`, controller("AnyController", ["show"])]));
    const names = ["settings", "relationships", "status", "address", "profile", "identity", "person", "news", "media", "domain_blocks"];
    expect(endpoints({ ...routing(names.map((name) => `  resource :${name}, only: :show\n`).join("")), ...files })).toEqual(names.map((name, at) => `GET /${name} app/controllers/${controllers[at]}_controller.rb:2`));
  });

  test("reads a block the same in braces, with do and end, and on one line", () => {
    const wide = "  concern :batch do\n    collection do\n      post :batch\n    end\n  end\n  resources :media, only: :show, concerns: :batch do\n    member do\n      get :player\n      get :cover\n    end\n    collection do\n      get :newest, constraints: { format: :csv }\n    end\n  end\n  get '/health', to: 'health#show'\n";
    const paths = (draw) => endpoints(routing(draw)).map((line) => line.replace(/ config.*$/, ""));
    expect(paths(wide)).toEqual(["GET /media/:id", "GET /media/:id/player", "GET /media/:id/cover", "GET /media/newest", "GET /health", "POST /media/batch"]);
    for (const [written, instead] of [
      ["member do\n      get :player\n      get :cover\n    end", "member { get :player; get :cover }"],
      ["member do\n      get :player\n      get :cover\n    end", "member {\n      get :player\n      get :cover\n    }"],
      ["member do\n      get :player\n      get :cover\n    end", "member do get :player; get :cover end"],
      ["collection do\n      post :batch\n    end", "collection { post :batch }"],
      ["concern :batch do\n    collection do\n      post :batch\n    end\n  end", "concern :batch do collection { post :batch } end"],
      ["collection do\n      get :newest, constraints: { format: :csv }\n    end", "collection { get :newest, constraints: { format: :csv } }"],
      ["get :cover\n    end", "get :cover\n    end if covers?"],
    ]) {
      expect(wide).toContain(written);
      expect([instead, paths(wide.replace(written, instead))]).toEqual([instead, paths(wide)]);
    }
  });

  test("takes a hash, a lambda and a pattern in braces for no block, also over more lines", () => {
    const lines = (scope) => endpoints(routing(`  namespace :admin do\n    ${scope} do\n      resources :users, only: :index\n    end\n    resources :orders, only: :index\n  end\n  resources :tides, only: :index\n`)).map((line) => line.split(" ")[1]);
    for (const scope of ["scope '/v1', constraints: {\n      format: :json\n    }", "scope '/v1', constraints: { format: :json }", "scope '/v1', :constraints => {\n      id: /[a-z]{2}\\d{3}/,\n      host: \"#{HOST}\"\n    }, defaults: { format: 'json' }", "scope '/v1', constraints: ->(req) {\n      req.host == 'shop'\n    }", "scope '/v1', constraints: lambda { |req| req.ssl? }", "scope '/v1', constraints: { id: %r{\\w{3}/x} }"]) {
      expect([scope, lines(scope)]).toEqual([scope, ["/admin/v1/users", "/admin/orders", "/tides"]]);
    }
    expect(lines("scope '/v1'").concat(endpoints(routing("  get '/old', to: redirect { |params, req| '/new' }\n  get '/new', to: 'home#show'\n")).map((line) => line.split(" ")[1]))).toEqual(["/admin/v1/users", "/admin/orders", "/tides", "/new"]);
  });

  test("reads the options of a route on whichever line they stand", () => {
    const actions = ["index", "show", "new", "create", "edit", "update", "destroy"];
    const app = { "app/controllers/products_controller.rb": controller("ProductsController", actions), "app/controllers/carts_controller.rb": controller("CartsController", actions), "app/controllers/health_controller.rb": controller("HealthController", ["show"]) };
    const spread = `  resources :products,\n            # Read only for now.\n            only: %i[index show]\n  resources :carts, only: [\n    :index,\n    :create\n  ], path:\n    "baskets" do\n    get :totals,\n      on: :collection\n  end\n  get "/health", # For the load balancer.\n    to: "health#show"\n  match "/both", via: %i[\n    get\n    post\n  ], to: "health#show"\n`;
    const inline = '  resources :products, only: %i[index show]\n  resources :carts, only: [:index, :create], path: "baskets" do\n    get :totals, on: :collection\n  end\n  get "/health", to: "health#show"\n  match "/both", via: %i[get post], to: "health#show"\n';
    const paths = (draw) => project({ ...routing(draw), ...app }).routes.map((route) => `${route.m} ${route.p}`);
    expect(paths(spread)).toEqual(["GET /products", "GET /products/:id", "GET /baskets", "POST /baskets", "GET /baskets/totals", "GET /health", "GET /both", "POST /both"]);
    expect(paths(inline)).toEqual(paths(spread));
    expect(paths(spread.replaceAll("\n", "\r\n"))).toEqual(paths(spread));
  });

  test("adds the routes of a concern where it is used only, also from a file that is drawn", () => {
    const concern = "  concern :commentable do\n    resources :comments, only: [:index]\n    member do\n      post :flag\n    end\n  end\n  concern :never do\n    resources :ghosts\n  end\n";
    const answered = { "app/controllers/comments_controller.rb": controller("CommentsController", ["index"]), "app/controllers/products_controller.rb": controller("ProductsController", ["show", "flag"]) };
    const at = (draw, more = {}) => endpoints({ ...routing(draw), ...answered, ...more });
    const comments = ["GET /products/:id app/controllers/products_controller.rb:2", "GET /products/:product_id/comments app/controllers/comments_controller.rb:2", "POST /products/:id/flag app/controllers/products_controller.rb:4"];
    expect(at(`${concern}  resources :products, only: :show, concerns: :commentable\n`)).toEqual(comments);
    expect(at(`${concern}  resources :products, only: :show, concerns: [:commentable, :missing]\n`)).toEqual(comments);
    expect(at(`${concern}  resources :products, only: :show do\n    concerns :commentable\n  end\n`)).toEqual(comments);
    expect(at(`${concern}  draw(:shop)\n`, { "config/routes/shop.rb": "resources :products, only: :show, concerns: :commentable\n" })).toEqual(comments);
    expect(at(`  draw(:concerns)\n  resources :products, only: :show, concerns: :commentable\n`, { "config/routes/concerns.rb": concern })).toEqual(comments);
    expect(at(`${concern}  concern :all do\n    concerns :commentable\n  end\n  namespace :admin do\n    resources :products, :orders, only: [], concerns: :all\n  end\n`).map((line) => line.split(" ")[1])).toEqual(["/admin/products/:product_id/comments", "/admin/products/:id/flag", "/admin/orders/:order_id/comments", "/admin/orders/:id/flag"]);
    expect(at("  concern :round do\n    resources :rounds, only: :index, concerns: :round\n  end\n  concerns :round\n").length).toBeLessThan(12);
    expect(at(concern)).toEqual([]);
  });

  test("leads resources with a module: to the controller in that folder, and what is nested in them too", () => {
    const shop = project({
      ...routing("  resources :orders, only: [] do\n    resources :refunds, module: :orders, only: :create do\n      resource :receipt, only: :show\n    end\n  end\n  resource :cart, module: 'shop/open', only: :show\n"),
      "app/controllers/orders/refunds_controller.rb": controller("Orders::RefundsController", ["create"]),
      "app/controllers/orders/receipts_controller.rb": controller("Orders::ReceiptsController", ["show"]),
      "app/controllers/shop/open/carts_controller.rb": controller("Shop::Open::CartsController", ["show"]),
    });
    expect(shop.routes.map((route) => `${route.m} ${route.p} ${route.file}:${route.line}`)).toEqual(["POST /orders/:order_id/refunds app/controllers/orders/refunds_controller.rb:2", "GET /orders/:order_id/refunds/:refund_id/receipt app/controllers/orders/receipts_controller.rb:2", "GET /cart app/controllers/shop/open/carts_controller.rb:2"]);
    expect(shop.links.filter((link) => link.a === "config/routes.rb").map((link) => link.labels[0])).toEqual(["Orders::RefundsController", "Orders::ReceiptsController", "Shop::Open::CartsController"]);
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
      "app/javascript/live.js > config/routes.rb GET /cable, POST /blog",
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
