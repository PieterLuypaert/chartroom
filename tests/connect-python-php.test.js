import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { resolverFor } from "../draw/resolve.js";
import { psr4Of } from "../draw/resolve/php.js";
import { scan } from "../draw/scan.js";

function linked(sources, configs) {
  const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
  const { routes, links, files: read } = connect(files, resolverFor(files, configs));
  return {
    routes: routes.map((route) => `${route.m} ${route.p}`),
    http: links.filter((link) => link.k === "http").map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`),
    imports: links.filter((link) => link.k === "import").map((link) => `${link.a} > ${link.b}`),
    packages: Object.fromEntries(read.map((file) => [file.path, file.packages])),
  };
}

const leads = (code, from, others) => {
  const { imports, packages } = linked({ ...Object.fromEntries(others.map((path) => [path, ""])), [from]: `${code}\n` });
  return { to: imports.map((line) => line.split(" > ")[1]), packages: packages[from] };
};

describe("a byte order mark at the start of a file", () => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-mark-")));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  const read = async (name, sources, mark) => {
    for (const [path, text] of Object.entries(sources)) {
      mkdirSync(join(work, name, path, ".."), { recursive: true });
      writeFileSync(join(work, name, path), `${mark}${text}`);
    }
    const { links, files } = await scan(join(work, name));
    return { links: links.map((link) => `${link.a} > ${link.b}`), packages: files.flatMap((file) => file.packages) };
  };

  test("makes no difference to the lines of C# files or to the paths of a tsconfig.json", async () => {
    const csharp = {
      "Api/Orders.cs": "namespace Shop.Api;\npublic class Orders { public Order One(Totals totals) => totals.Of(1); }\n",
      "Models/Order.cs": "namespace Shop.Models;\npublic record Order(int Id);\n",
      "Models/Totals.cs": "using Shop.Models;\nnamespace Shop.Models.Sums;\npublic class Totals { public Order Of(int id) => new Order(id); }\n",
      "Api/Page.cs": "using Shop.Models;\npublic class Page { public Order Shown; }\n",
    };
    const typed = { "tsconfig.json": '{ "compilerOptions": { "paths": { "@shop/*": ["./src/*"] } } }', "src/order.ts": "export const order = 1;\n", "page.ts": 'import { order } from "@shop/order";\n' };
    for (const [name, sources] of [["csharp", csharp], ["typed", typed]]) {
      const without = await read(`${name}-plain`, sources, "");
      expect(without.links.length).toBeGreaterThan(0);
      expect(await read(`${name}-marked`, sources, "\uFEFF")).toEqual(without);
    }
  });
});
