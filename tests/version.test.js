import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const read = (path) => readFileSync(join(root, path), "utf8");

test("names one version in mod.json, package.json and the changelog's newest release", () => {
  const mod = JSON.parse(read("mods/chartroom/mod.json")).version;
  const pkg = JSON.parse(read("package.json")).version;
  const newest = /^## \[(\d+\.\d+\.\d+)\]/m.exec(read("CHANGELOG.md"))?.[1];
  expect(mod).toMatch(/^\d+\.\d+\.\d+$/);
  expect([pkg, newest]).toEqual([mod, mod]);
});
