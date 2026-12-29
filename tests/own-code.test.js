import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { scan } from "../draw/scan.js";

const made = [];
afterAll(() => made.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

async function read(sources) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-own-")));
  made.push(root);
  for (const [path, text] of Object.entries(sources)) {
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const { files, links } = await scan(root);
  return { links: links.map((link) => `${link.a} > ${link.b}`).sort(), packages: [...new Set(files.flatMap((file) => file.packages))].sort() };
}

describe("an alias no tsconfig.json names", () => {
  test("$lib leads to the library of the SvelteKit app the file is in", async () => {
    const app = (name) => ({ [`${name}/package.json`]: "{}", [`${name}/src/routes/+page.svelte`]: "<script>\nimport Cart from '$lib/Cart.svelte';\nimport { total } from '$lib';\nimport db from '$lib/server/db.js';\n</script>\n", [`${name}/src/lib/Cart.svelte`]: "", [`${name}/src/lib/index.ts`]: "", [`${name}/src/lib/server/db.ts`]: "" });
    const linesOf = (name) => ["Cart.svelte", "index.ts", "server/db.ts"].map((to) => `${name}/src/routes/+page.svelte > ${name}/src/lib/${to}`);
    expect(await read({ ...app("shop"), ...app("admin") })).toEqual({ links: [...linesOf("admin"), ...linesOf("shop")], packages: [] });
  });

  test("@/, ~/ and #/ lead to the src or the top of the app the file is in", async () => {
    const page = "import Card from '@/components/Card';\nimport logo from '@/assets/logo.png';\nimport { useCart } from '~/stores/cart';\nimport { cn } from '#/utils';\nimport { z } from '@scope/zod';\n";
    expect(await read({
      "package.json": "{}", "src/components/Card.jsx": "", "src/utils.js": "",
      "frontend/vite.config.js": "", "frontend/src/App.jsx": page, "frontend/src/components/Card.jsx": "", "frontend/src/stores/cart.js": "",
      "web/package.json": "{}", "web/pages/index.vue": `<script>\n${page}</script>\n`, "web/components/Card.vue": "", "web/stores/cart.ts": "", "web/utils.ts": "",
    })).toEqual({
      links: ["frontend/src/App.jsx > frontend/src/components/Card.jsx", "frontend/src/App.jsx > frontend/src/stores/cart.js", "frontend/src/App.jsx > src/utils.js", "web/pages/index.vue > web/components/Card.vue", "web/pages/index.vue > web/stores/cart.ts", "web/pages/index.vue > web/utils.ts"],
      packages: ["@scope/zod"],
    });
  });

  test("~/ leads to the app folder of Nuxt 4", async () => {
    expect((await read({ "nuxt.config.ts": "", "app/pages/index.vue": "<script>\nimport { useCart } from '~/composables/cart';\n</script>\n", "app/composables/cart.ts": "" })).links).toEqual(["app/pages/index.vue > app/composables/cart.ts"]);
  });

  test("leads to no file that only lies nearer", async () => {
    expect((await read({ "package.json": "{}", "src/shop/page.js": "import { cn } from '@/utils';\n", "src/shop/utils.js": "", "src/utils.js": "" })).links).toEqual(["src/shop/page.js > src/utils.js"]);
  });
});

describe("PHP classes of one namespace", () => {
  const php = (namespace, code) => `<?php\nnamespace ${namespace};\n${code}\n`;
  const POST = php("App\\Models", "class Post {}");

  test("draw a line where one uses another", async () => {
    const uses = ["class User { function posts() { return $this->hasMany(Post::class); } }", "class User { function add() { return new Post; } }", "class User extends Post {}", "class User { function add(Post $post) {} }", "class User { function add(): ?Post {} }", "class User { function all() { return Post::all(); } }", "class User { private readonly Post|null $post; }", "function f($x) { return $x instanceof Post; }", "class User { use Post; }", "$x = new \\App\\Models\\Post();"];
    for (const code of uses) expect([code, (await read({ "app/Models/Post.php": POST, "app/Models/User.php": php("App\\Models", code) })).links]).toEqual([code, ["app/Models/User.php > app/Models/Post.php"]]);
  });

  test("draw none for a name in a string, a comment, the page or another namespace, or of a method", async () => {
    for (const code of ["$x = 'Post';", '$x = "a Post";', "// new Post\n/* new Post */\n/** @see Post */", "$this->Post(); self::Post; $Post = 1;", "$x = <<<A\n  Post\n  A;", "function Post() {}", "?> <b>Post</b> <?php"]) {
      expect([code, (await read({ "app/Models/Post.php": POST, "app/Models/User.php": php("App\\Models", code) })).links]).toEqual([code, []]);
    }
    expect((await read({ "app/Models/Post.php": POST, "app/Http/User.php": php("App\\Http", "class User extends Post {}") })).links).toEqual([]);
  });

  test("leave a name brought in with use to that class", async () => {
    const files = { "composer.json": '{"autoload":{"psr-4":{"App\\\\":"app/"}}}', "app/Models/Post.php": POST, "app/Forum/Post.php": php("App\\Forum", "class Post {}"), "app/Forum/Mail/Sent.php": php("App\\Forum\\Mail", "class Sent {}") };
    expect((await read({ ...files, "app/Forum/User.php": php("App\\Forum", "use App\\Models\\Post;\nclass User extends Post {}") })).links).toEqual(["app/Forum/User.php > app/Models/Post.php"]);
    expect((await read({ ...files, "app/Forum/User.php": php("App\\Forum", "use App\\Models\\Post as Article;\nclass User extends Post { function a(): Article {} }") })).links).toEqual(["app/Forum/User.php > app/Forum/Post.php", "app/Forum/User.php > app/Models/Post.php"]);
    expect((await read({ ...files, "app/Forum/User.php": php("App\\Forum", "use App\\Models;\nclass User extends Models\\Post { function a(): Mail\\Sent {} }") })).links).toEqual(["app/Forum/User.php > app/Forum/Mail/Sent.php", "app/Forum/User.php > app/Models/Post.php"]);
  });
});

describe("Go files of one package", () => {
  const STORE = "package orders\n\ntype Store struct {\n\tName string\n}\n\ntype cart struct{}\n\nfunc NewStore() *Store { return nil }\n\nfunc total(a int) int { return a }\n\nconst (\n\tMaxOrders = 5\n\tdefaultPort = 80\n)\n\nvar logger = 1\n";

  test("draw a line where one uses what another declares", async () => {
    for (const code of ["type Handler struct {\n\tstore *Store\n}", "func Make() { NewStore() }", "func sum() int { return total(5) }", "func isFull(n int) bool { return n > MaxOrders }", "func port() int { return defaultPort }", "type Page struct {\n\tcart *cart\n}", "var all []cart", "func Get() Store { return Store{} }", "type Wide struct {\n\tStore\n}"]) {
      expect([code, (await read({ "go.mod": "module shop\n", "orders/store.go": STORE, "orders/handler.go": `package orders\n\n${code}\n` })).links]).toEqual([code, ["orders/handler.go > orders/store.go"]]);
    }
  });

  test("draw none for a name in a string or a comment, a field, a method or a name of its own", async () => {
    for (const code of ['const x = "Store"', "// NewStore makes one.\n/* total( */", "func f(x db.Conn) { x.Store() ; db.NewStore() }", "func f() { logger := 2; use(logger) }", "func f(logger int) { use(logger) }", "type Page struct {\n\tStore string\n\ttotal int\n}", "func f() { g(Page{Store: 1}) }", "func f() { total, err := g(); use(total, err) }"]) {
      expect([code, (await read({ "go.mod": "module shop\n", "orders/store.go": STORE, "orders/handler.go": `package orders\n\n${code}\n` })).links]).toEqual([code, []]);
    }
    expect((await read({ "go.mod": "module shop\n", "orders/store.go": STORE, "ports/handler.go": "package ports\n\nvar x = NewStore()\n" })).links).toEqual([]);
  });

  test("do not count its tests as what it uses, though these use it", async () => {
    const { links } = await read({ "go.mod": "module shop\n", "orders/store.go": STORE, "orders/handler.go": "package orders\n\nfunc Make() { fake() }\n", "orders/store_test.go": "package orders\n\nfunc fake() {}\nfunc TestStore(t *testing.T) { NewStore() }\n", "orders/more_test.go": "package orders_test\n\nfunc TestMore(t *testing.T) { NewStore(); fake() }\n" });
    expect(links).toEqual(["orders/store_test.go > orders/store.go"]);
  });
});

describe("Go modules of one repository", () => {
  const files = { "shared/money/money.go": "package money\n\nfunc Add() {}\n", "api/main.go": 'package main\n\nimport (\n\t"example.com/shop/shared/money"\n\t"github.com/gin-gonic/gin"\n)\n' };
  const found = { links: ["api/main.go > shared/money/money.go"], packages: ["github.com/gin-gonic/gin"] };

  test("lead to each other with a replace", async () => {
    expect(await read({ ...files, "shared/go.mod": "module example.com/shop/shared\n", "api/go.mod": "module example.com/shop/api\n\nreplace example.com/shop/shared => ../shared\n" })).toEqual(found);
    expect(await read({ ...files, "shared/go.mod": "module example.com/fork\n", "api/go.mod": "module example.com/shop/api\n\nreplace (\n\texample.com/other v1.2.0 => github.com/x/y v1.0.0\n\texample.com/shop/shared v0.0.0 => ../shared // ours\n)\n" })).toEqual(found);
  });

  test("stay a package when the replace leads out of the repository", async () => {
    expect(await read({ "go.mod": "module shop\n\nreplace github.com/x/money => ../money\n", "main.go": 'package main\n\nimport "github.com/x/money/coins"\n' })).toEqual({ links: [], packages: ["github.com/x/money"] });
  });

  test("lead to the nearest of two with one name", async () => {
    const app = (name) => ({ [`${name}/go.mod`]: "module example\n", [`${name}/main.go`]: 'package main\n\nimport "example/db"\n', [`${name}/db/db.go`]: "package db\n" });
    expect((await read({ ...app("a"), ...app("b") })).links).toEqual(["a/main.go > a/db/db.go", "b/main.go > b/db/db.go"]);
  });

  test("lead to each other with a go.work, also when one lies in the other", async () => {
    expect(await read({ ...files, "go.work": "go 1.22\n\nuse (\n\t./api\n\t./shared\n)\n", "shared/go.mod": "module example.com/shop/shared\n", "api/go.mod": "module example.com/shop/api\n" })).toEqual(found);
    expect(await read({ ...files, "go.mod": "module example.com/shop\n", "shared/go.mod": "module example.com/shop/shared\n" })).toEqual(found);
  });
});
