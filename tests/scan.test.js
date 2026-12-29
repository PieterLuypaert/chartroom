import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scan } from "../draw/scan.js";

describe("scan, however large the project", () => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-scan-")));
  const write = (project, path, text) => {
    mkdirSync(join(work, project, path, ".."), { recursive: true });
    writeFileSync(join(work, project, path), text);
  };
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  test("reads every code file of a project with more than 6000 of them", async () => {
    for (let index = 0; index < 6100; index += 1) write("many", `src/part-${index % 50}/file-${index}.ts`, `export const value${index} = ${index};\n`);
    write("many", "src/index.ts", 'import { value6099 } from "./part-49/file-6099";\nexport default value6099;\n');
    const read = await scan(join(work, "many"));
    expect(read.files).toHaveLength(6101);
    expect(read.links.map((one) => `${one.a} > ${one.b}`)).toEqual(["src/index.ts > src/part-49/file-6099.ts"]);
  });

  test("reads a code file however big it is, with its imports", async () => {
    write("big", "src/tables.ts", `import { port } from "./port";\nexport const rows = [\n${"  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],\n".repeat(16000)}];\n`);
    write("big", "src/port.ts", "export const port = 1;\n");
    const read = await scan(join(work, "big"));
    const tables = read.files.find((file) => file.path === "src/tables.ts");
    expect(tables.loc).toBe(16004);
    expect(read.links.map((one) => `${one.a} > ${one.b}`)).toEqual(["src/tables.ts > src/port.ts"]);
  });

  test("reads a project's own .d.ts files, but not those a build writes", async () => {
    write("typed", "src/deck.ts", 'import type { Deck } from "../types";\nexport const deck: Deck = { cards: [] };\n');
    write("typed", "types/index.d.ts", "export interface Deck { cards: string[] }\n");
    write("typed", "dist/index.d.ts", "export declare const deck: unknown;\n");
    write("typed", "src/app.min.js", "var a=1;\n");
    const read = await scan(join(work, "typed"));
    expect(read.files.map((file) => file.path).sort()).toEqual(["src/deck.ts", "types/index.d.ts"]);
    expect(read.links.map((one) => `${one.a} > ${one.b}`)).toEqual(["src/deck.ts > types/index.d.ts"]);
  });

  test("leaves out a file with a code file's name that is not text", async () => {
    write("binary", "src/real.ts", "export const real = true;\n");
    write("binary", "src/packed.js", "\0\0\0binary");
    expect((await scan(join(work, "binary"))).files.map((file) => file.path)).toEqual(["src/real.ts"]);
  });
});

describe("scan of what may not be read", () => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-shut-")));
  const write = (path, text = "export {};\n") => {
    mkdirSync(join(work, path, ".."), { recursive: true });
    writeFileSync(join(work, path), text);
  };
  const shut = [];
  const close = (path) => {
    chmodSync(join(work, path), 0o000);
    shut.push(path);
  };
  afterAll(() => {
    for (const path of shut) chmodSync(join(work, path), 0o755);
    rmSync(work, { recursive: true, force: true });
  });
  const read = async (project) => {
    const logged = spyOn(console, "log").mockImplementation(() => {});
    const { files } = await scan(join(work, project));
    const lines = logged.mock.calls.map(([line]) => line);
    logged.mockRestore();
    return { paths: files.map((file) => file.path), lines };
  };

  test("leaves out a folder without git, and draws the rest", async () => {
    write("shop/api/orders.ts");
    write("shop/data/postgres/dump.ts");
    write("shop/web/page.ts");
    close("shop/data/postgres");
    const { paths, lines } = await read("shop");
    expect(paths).toEqual(["api/orders.ts", "web/page.ts"]);
    expect(lines).toEqual([expect.stringMatching(/^chartroom: data\/postgres was left out: EACCES/)]);
  });

  test("leaves out a folder that is gone by then", async () => {
    write("ferry/api/orders.ts");
    write("ferry/tmp/build.ts");
    const script = `const disk = require("node:fs/promises"); const { readdir } = disk; let reads = 0;
      disk.readdir = async (path, options) => { if (path.endsWith("/tmp") && ++reads === 2) await disk.rm(path, { recursive: true }); return readdir(path, options); };
      const { scan } = await import(${JSON.stringify(join(import.meta.dir, "..", "draw", "scan.js"))});
      console.log(JSON.stringify((await scan(${JSON.stringify(join(work, "ferry"))})).files.map((file) => file.path)));`;
    const lines = Bun.spawnSync(["bun", "-e", script]).stdout.toString().trim().split("\n");
    expect(lines).toEqual([expect.stringMatching(/^chartroom: tmp was left out: ENOENT/), '["api/orders.ts"]']);
  });

  test("goes without a settings file it may not read, with git too", async () => {
    write("harbour/tsconfig.json", "{}");
    write("harbour/api/orders.ts");
    close("harbour/tsconfig.json");
    for (const isGit of [false, true]) {
      if (isGit) Bun.spawnSync(["git", "init", "-q", join(work, "harbour")]);
      const { paths, lines } = await read("harbour");
      expect([paths, lines]).toEqual([["api/orders.ts"], [expect.stringMatching(/^chartroom: tsconfig.json was left out: EACCES/)]]);
    }
  });
});

describe("scan across repositories", () => {
  const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-repos-")));
  const write = (root, path, text = "export {};\n") => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const git = (root, ...args) => {
    const result = Bun.spawnSync(["git", "-C", root, ...args]);
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
    return result.stdout.toString().trim();
  };
  const repo = (root, path) => {
    mkdirSync(root, { recursive: true });
    git(root, "init", "-q");
    write(root, path);
    write(root, ".gitignore", "ignored/\n");
    write(root, "ignored/not-charted.ts");
    git(root, "add", ".");
    git(root, "-c", "user.name=Chartroom Test", "-c", "user.email=test@example.test", "commit", "-qm", "fixture");
  };
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  test("charts an initialized git submodule and honours its ignore rules", async () => {
    const root = join(work, "submodule");
    const shared = join(work, "shared");
    repo(root, "main.ts");
    repo(shared, "shared.ts");
    git(root, "-c", "protocol.file.allow=always", "submodule", "add", "-q", shared, "libs/shared");
    write(join(root, "libs/shared"), "ignored/not-charted.ts");
    const { files, repos } = await scan(root);
    expect(files.map(({ path, repo }) => [path, repo])).toEqual([["libs/shared/shared.ts", "libs/shared"], ["main.ts", ""]]);
    expect(repos.map(({ path }) => path).sort()).toEqual(["", "libs/shared"]);
  });

  test("charts a nested repository without scanning ignored folders", async () => {
    const root = join(work, "nested");
    repo(root, "main.ts");
    repo(join(root, "services/billing"), "invoice.ts");
    repo(join(root, "ignored/repo"), "secret.ts");
    const { files, repos } = await scan(root);
    expect(files.map(({ path, repo }) => [path, repo])).toEqual([["main.ts", ""], ["services/billing/invoice.ts", "services/billing"]]);
    expect(repos.map(({ path }) => path).sort()).toEqual(["", "services/billing"]);
  });

  test("charts loose code beside repositories, without walking their ignored files", async () => {
    const root = join(work, "mixed");
    repo(join(root, "api"), "handler.ts");
    repo(join(root, "web"), "page.ts");
    write(root, "run.ts");
    write(root, "scripts/build.ts");
    const { files } = await scan(root);
    expect(files.map(({ path, repo }) => [path, repo])).toEqual([["api/handler.ts", "api"], ["run.ts", ""], ["scripts/build.ts", ""], ["web/page.ts", "web"]]);
  });
});
