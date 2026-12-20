import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
