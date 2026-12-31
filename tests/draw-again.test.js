import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "./fake-herdr.js";
import { readChart } from "../mods/chartroom/model.js";

const { fromScratchWords } = await import("../mods/chartroom/find.js");

const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-again-")));
const claudeLog = join(work, "claude.log");
const fakeClaude = join(work, "claude");
writeFileSync(fakeClaude, `#!/bin/sh\nexec bun ${join(import.meta.dir, "fake-claude.js")} "$@"\n`);
chmodSync(fakeClaude, 0o755);
afterAll(() => rmSync(work, { recursive: true, force: true }));

let project;
let count = 0;
beforeEach(() => {
  project = join(work, `shop-${count++}`);
  mkdirSync(project);
  Bun.spawnSync(["git", "init", "-q", project]);
});

const write = (path, text) => {
  mkdirSync(join(project, path, ".."), { recursive: true });
  writeFileSync(join(project, path), text);
};
const many = (part, count) => Array.from({ length: count }, (_, index) => write(`${part}/file${index}.ts`, `export const value = "${part} ${index}";\n`));
function draw(flags = [], extra = {}) {
  writeFileSync(claudeLog, "");
  const run = Bun.spawnSync(["bun", join(import.meta.dir, "..", "draw", "draw.js"), project, ...flags], { env: { ...process.env, CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: claudeLog, ...extra } });
  return run.exitCode;
}
const moves = (list) => ({ FAKE_CLAUDE_MOVES: JSON.stringify(Object.fromEntries(Object.entries(list).map(([from, to]) => [join(project, from), to && join(project, to)]))) });
const chart = () => JSON.parse(readFileSync(join(project, ".chartroom", "chart.json"), "utf8"));
const progress = () => JSON.parse(readFileSync(join(project, ".chartroom", "progress.json"), "utf8"));
const asked = () => readFileSync(claudeLog, "utf8").trim().split("\n").filter(Boolean);
const labels = () => chart().nodes.map((node) => node.label);

describe("a file that goes while the parts are named", () => {
  test("is left out by itself, and every other file is described", () => {
    many("api", 30);
    expect(draw([], moves({ "api/file3.ts": null }))).toBe(0);
    expect(chart().files).toHaveLength(29);
    expect(chart().files.every((file) => file.name.startsWith("Named "))).toBe(true);
    expect([progress().undescribed, chart().meta.counts.undescribed]).toEqual([0, 0]);
  });

  test("by a new name costs its batch nothing, and an update finds it there", () => {
    for (const part of ["api", "jobs", "web"]) many(part, 40);
    write("web/uses.ts", 'import { value } from "./file7";\n');
    expect(draw([], moves({ "web/file7.ts": "web/renamed.ts" }))).toBe(0);
    expect(chart().files.filter((file) => file.name.startsWith("Named "))).toHaveLength(120);
    expect(chart().files.map((file) => file.p)).not.toContain("web/file7.ts");
    expect(chart().links).toEqual([]);
    expect(draw(["--update"])).toBe(0);
    expect(asked()).toEqual(["describe web/renamed.ts"]);
    expect(chart().files).toHaveLength(121);
  });

  test("with all the others leaves nothing to chart, and says so", () => {
    write("api/only.ts", "export const only = 1;\n");
    expect(draw([], moves({ "api/only.ts": null }))).toBe(1);
    expect(progress()).toMatchObject({ step: "failed", error: "there is no code left here to chart" });
  });
});

describe("an update", () => {
  const routeNames = () => Object.fromEntries(chart().routes.map((route) => [`${route.m} ${route.p}`, [route.name, route.d]]));

  test("describes an endpoint whose path another file changed", () => {
    write("api/server.ts", 'import { orders } from "./orders";\napp.use("/api", orders);\n');
    write("api/orders.ts", 'export const orders = Router();\norders.get("/orders", list);\n');
    expect(draw()).toBe(0);
    const about = chart().files.find((file) => file.p === "api/orders.ts");
    write("api/server.ts", 'import { orders } from "./orders";\napp.use("/api/v2", orders);\n');
    expect(draw(["--update"])).toBe(0);
    expect(asked()).toEqual(["describe api/orders.ts api/server.ts"]);
    expect(routeNames()).toEqual({ "GET /api/v2/orders": ["Asks /api/v2/orders", "Answers a question."] });
    expect(chart().files.find((file) => file.p === "api/orders.ts")).toMatchObject({ name: about.name, d: about.d });
    expect(progress()).toMatchObject({ files: 2, kept: 2, undescribed: 0 });
    expect(draw(["--update"])).toBe(0);
    expect(asked()).toEqual([]);
  });

  test("describes a route added in config/routes.rb to a controller that did not change", () => {
    write("config/application.rb", "module Shop\nend\n");
    write("app/controllers/orders_controller.rb", "class OrdersController\n  def index\n  end\n\n  def show\n  end\nend\n");
    write("config/routes.rb", "Rails.application.routes.draw do\n  resources :orders, only: [:index]\nend\n");
    expect(draw()).toBe(0);
    write("config/routes.rb", "Rails.application.routes.draw do\n  resources :orders, only: [:index, :show]\nend\n");
    expect(draw(["--update"])).toBe(0);
    expect(routeNames()).toEqual({ "GET /orders": ["Asks /orders", "Answers a question."], "GET /orders/:id": ["Asks /orders/:id", "Answers a question."] });
  });

  test("shows a part whose files all went once more, to say what was removed, and then no longer", () => {
    write("api/a.ts", "export const a = 1;\n");
    for (const name of ["one", "two"]) write(`jobs/${name}.ts`, `export const ${name} = 1;\n`);
    many("web", 20);
    expect(draw()).toBe(0);
    expect(labels()).toEqual(["The api", "The jobs", "The web"]);
    rmSync(join(project, "jobs"), { recursive: true });
    expect(draw(["--update"])).toBe(0);
    expect(labels()).toEqual(["The api", "The jobs", "The web"]);
    expect(chart().changes.map((one) => [one.p, one.c, one.n])).toEqual([["jobs/one.ts", "gone", "jobs"], ["jobs/two.ts", "gone", "jobs"]]);
    expect(draw(["--update"])).toBe(0);
    expect(labels()).toEqual(["The api", "The web"]);
    write("jobs/three.ts", "export const three = 1;\n");
    expect(draw(["--update"])).toBe(0);
    expect(labels()).toEqual(["The api", "The jobs", "The web"]);
  });
});

test("a pattern from Claude with braces, and one that cannot be read, do not end the drawing", () => {
  write("web/page.ts", "export const page = 1;\n");
  write("vite.config.ts", "export default {};\n");
  expect(draw([], { FAKE_CLAUDE_PATHS: JSON.stringify({ web: ["{*.config.js,*.config.ts}", null, "web/**"] }) })).toBe(0);
  expect(chart().files.map((file) => [file.p, file.n])).toEqual([["vite.config.ts", "web"], ["web/page.ts", "web"]]);
});

test("the calls named before drawing again are the calls it makes, however small the parts", () => {
  for (let part = 0; part < 12; part += 1) many(`area${part}`, 3 + part);
  many("web", 41);
  write("run.ts", "export const run = 1;\n");
  expect(draw()).toBe(0);
  const { name, filesOf } = readChart(readFileSync(join(project, ".chartroom", "chart.json"), "utf8"));
  const { detail } = fromScratchWords({ name, sizes: [...filesOf.values()].map((paths) => paths.length) });
  expect(draw(["--fresh"])).toBe(0);
  expect(asked()).toHaveLength(16);
  expect(detail).toContain("all 144 files: about 16 calls");
  expect(progress().calls).toBe(15);
});
