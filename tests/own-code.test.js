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
