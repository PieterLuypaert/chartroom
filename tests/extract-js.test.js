import { describe, expect, test } from "bun:test";
import { connect } from "../draw/connect.js";
import { extract } from "../draw/extract.js";
import { withoutJsComments } from "../draw/extract/js-comments.js";
import { resolverFor } from "../draw/resolve.js";

function linked(sources) {
  const files = Object.entries(sources).map(([path, text]) => ({ path, repo: "", ...extract(path, text) }));
  const { routes, links } = connect(files, resolverFor(files));
  return {
    routes: routes.map((route) => `${route.m} ${route.p}`),
    http: links.filter((link) => link.k === "http").map((link) => `${link.a} > ${link.b} ${link.labels.join(", ")}`),
    imports: links.filter((link) => link.k === "import").map((link) => `${link.a} > ${link.b}`),
  };
}

describe("comments in JavaScript and TypeScript", () => {
  const linesOf = (code) => linked({ "page.ts": code, "ui.ts": "export const Button = 1;\n" }).imports;

  test("hide no import", () => {
    for (const code of [
      "import {\n  Button, // the primary one\n  Dialog,\n} from './ui';",
      "import {\n  Button,\n  // Dialog,\n} from './ui';",
      "import { Button /* , Dialog */ } from './ui';",
      "const ui = () => import(/* webpackChunkName: \"ui\" */ './ui');",
      "/* the page */ import { Button } from './ui';",
      "/** @type {import('./ui').Button} */\nconst button = null;",
    ]) expect([code, linesOf(code)]).toEqual([code, ["page.ts > ui.ts"]]);
    expect(extract("page.ts", "import {\n  Button, // the primary one\n  // Dialog,\n  Card,\n} from './ui';").imports).toEqual([{ spec: "./ui", names: ["Button", "Card"] }]);
  });

  test("hold no import, endpoint, request or mount", () => {
    for (const code of ["// const Dialog = lazy(() => import('./ui'))", "// const ui = require('./ui')", "/*\nimport { Button } from './ui';\nconst ui = require('./ui');\n*/", "start(); // import('./ui')"]) expect([code, linesOf(code)]).toEqual([code, []]);
    const found = extract("app.ts", "// app.get('/old', old)\n/* app.get('/older', older); */\n// fetch('/api/old')\n/* axios.get('/api/older') */\n// app.use('/v1', orders)\napp.get('/new', now);\n");
    expect([found.routes, found.requests, found.mounts]).toEqual([[{ m: "GET", p: "/new", line: 6 }], [], []]);
  });

  test("are told from what only looks like one, and leave every line its number", () => {
    for (const code of [
      "fetch('https://api.shop.com/orders');", "const a = \"/* no */\";", "const b = `// ${c ? `// ${d}` : '/*'} */`;", "const e = /https?:\\/\\/[^/*]+/g;", "const f = 'it\\'s // here';",
      "<a href=\"//cdn.shop.com\">See http://shop.com</a>", "<p>Don't</p>", "const g = 4 / 2; const h = g / 1;", "const open = \"/*\"; const close = '*/';", "/* never closed",
    ]) expect(withoutJsComments(code)).toBe(code);
    expect(withoutJsComments("a(); // one\nb(/* two\n three */ 1);\n// four")).toBe("a();  \nb( \n 1);\n ");
    expect(withoutJsComments("<p>Don't</p>; // gone\nx")).toBe("<p>Don't</p>;  \nx");
  });
});
