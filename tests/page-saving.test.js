import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, click, element, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { batchesOf, PageSaving, PART_LENGTH } = await import("../mods/chartroom/page-saving.js");
const { partsOf } = await import("../mods/chartroom/text-parts.js");
const { Levels } = await import("../mods/chartroom/levels.js");
const { pageStrip, saveMenu, savingStrip } = await import("../mods/chartroom/saving-view.js");

const draw = join(import.meta.dir, "../draw");
const raw = JSON.parse(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const COLORS = ["chrome", "background", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent"];
const theme = Object.fromEntries(COLORS.map((name, index) => [name, `#${String(index + 1).slice(-1).repeat(6)}`]));
const MOST_READ = 1024 * 1024;

class Panel {}
for (const name of Object.getOwnPropertyNames(PageSaving.prototype)) if (name !== "constructor") Panel.prototype[name] = PageSaving.prototype[name];

let folder;
let parts;
let panel;
let told;
let ran;
let seen;

const run = async (command, args) => {
  const done = Bun.spawnSync([command, ...args], { env: { ...process.env, TMPDIR: parts } });
  return { code: done.exitCode, stdout: done.stdout.toString(), stderr: done.stderr.toString() };
};

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "chartroom-page-"));
  parts = mkdtempSync(join(tmpdir(), "chartroom-parts-"));
  told = [];
  ran = [];
  seen = [];
  Object.assign(herdr, {
    exec: async (command, args) => (ran.push(command), run(command, args)),
    notify: (one) => void told.push(one),
    pickFolder: async () => folder,
    readTextFile: async (path) => {
      if (path.startsWith("/app/")) return '<svg viewBox="0 0 24 24"><path d="M4 4h16"/></svg>';
      if (!existsSync(path)) return null;
      const text = readFileSync(path, "utf8");
      if (Buffer.byteLength(text) > MOST_READ) throw new Error("the file is over 1 MiB");
      return text;
    },
    writeTextFile: async (path, text, expected) => {
      if (expected !== null || existsSync(path)) throw new Error("changed meanwhile");
      if (Buffer.byteLength(text) > MOST_READ) throw new Error("over 1 MiB");
      writeFileSync(path, text);
    },
    theme: () => theme,
  });
  panel = Object.assign(new Panel(), {
    chart: readChart(JSON.stringify(raw)), pageAsked: null, savingPage: null, isAskingAgain: false,
    view: () => ({ level: {} }), script: async (name) => join(draw, name), laidByElk: Levels.prototype.laidByElk,
    handle: { focus: () => seen.push("panel") }, saveMenuList: { focus: () => seen.push("menu") }, savePicture: () => seen.push("picture"),
  });
});
afterEach(() => {
  for (const one of [folder, parts]) rmSync(one, { recursive: true, force: true });
});
const hadWindow = globalThis.window;
afterAll(() => {
  resetHerdr();
  if (hadWindow === undefined) delete globalThis.window;
  else globalThis.window = hadWindow;
});

const plain = { notify() {}, stop_propagation() {} };

async function save(onNotify = () => {}) {
  let work = null;
  const cx = { notify: onNotify, timer: { after: (_ms, go) => setTimeout(go, 0) }, spawn: (go) => void (work = go(cx)) };
  panel.askPage(cx);
  panel.savePage(cx);
  await work;
}

const files = () => readdirSync(folder).sort();
const page = (name = "tide-tables-chart.html") => readFileSync(join(folder, name), "utf8");
const levelsIn = (html) => JSON.parse(/id="chart">([^]*?)<\/script>/.exec(html)[1]).levels;

describe("asking first", () => {
  test("says what goes in, and writes nothing before you say so", () => {
    panel.askPage(plain);
    expect(panel.isAskingPage()).toBe(true);
    expect(panel.pageAsked.words.detail).toContain("No other code");
    expect([ran, files()]).toEqual([[], []]);
    panel.dropPage(plain);
    expect(panel.isAskingPage()).toBe(false);
    panel.savePage({ ...plain, spawn: () => seen.push("saved") });
    expect(seen).toEqual([]);
  });

  test("takes the place of the question about drawing again, and goes with its chart", () => {
    panel.isAskingAgain = true;
    panel.askPage(plain);
    expect(panel.isAskingAgain).toBe(false);
    panel.chart = readChart(JSON.stringify(raw));
    expect(panel.isAskingPage()).toBe(false);
  });

  test("does nothing without a chart in view, or while a page is being saved", () => {
    panel.view = () => null;
    panel.askPage(plain);
    expect(panel.pageAsked).toBeNull();
    panel.view = () => ({ level: {} });
    panel.savingPage = { name: "Tide", done: 1, total: 8 };
    panel.askPage(plain);
    expect([panel.pageAsked, panel.canSavePage(panel.view())]).toEqual([null, false]);
  });
});

describe("saving the page", () => {
  test("writes every level drawn, tells how far it is and where it stands", async () => {
    const steps = [];
    await save(() => steps.push(panel.savingPage?.done));
    expect(told).toMatchObject([{ level: "success", title: "Saved as a web page", action: { name: "chartroom.picture" } }]);
    expect(told[0].body).toStartWith("tide-tables-chart.html in ");
    expect(files()).toEqual(["tide-tables-chart.html"]);
    const levels = levelsIn(page());
    expect(levels.length).toBe(8);
    expect(page().match(/<svg class="level/g).length).toBe(8);
    expect(page()).toContain(theme.accent);
    expect(steps.filter((done) => done !== undefined)).toEqual(expect.arrayContaining([0, 1, 4, 8]));
    expect(panel.savingPage).toBeNull();
    expect(readdirSync(parts)).toEqual([]);
  });

  test("replaces its own page, also one bigger than Herdr reads", async () => {
    panel.chart = readChart(JSON.stringify({ ...raw, project: { name: "Tide Tables", summary: "潮".repeat(500_000) } }));
    await save();
    const before = page();
    expect(Buffer.byteLength(before)).toBeGreaterThan(MOST_READ);
    panel.chart = readChart(JSON.stringify(raw));
    await save();
    expect(told.map((one) => one.level)).toEqual(["success", "success"]);
    expect(files()).toEqual(["tide-tables-chart.html"]);
    expect(page().length).toBeLessThan(before.length);
  });

  test("keeps the pages of two projects with a chart of the same name apart, and each replaces its own", async () => {
    for (const at of ["/code/tide", "/code/tide-fix", "/code/tide"]) {
      panel.folder = at;
      await save();
    }
    expect(files()).toEqual(["tide-tables-chart-2.html", "tide-tables-chart.html"]);
  });

  test("leaves a page of someone else, a link and a folder with that name alone", async () => {
    writeFileSync(join(folder, "tide-tables-chart.html"), "<p>mine</p>");
    await save();
    const ours = page("tide-tables-chart-2.html");
    rmSync(join(folder, "tide-tables-chart.html"));
    symlinkSync(join(folder, "tide-tables-chart-2.html"), join(folder, "tide-tables-chart.html"));
    rmSync(join(folder, "tide-tables-chart-2.html"));
    mkdirSync(join(folder, "tide-tables-chart-2.html"));
    await save();
    expect(files()).toEqual(["tide-tables-chart-2.html", "tide-tables-chart-3.html", "tide-tables-chart.html"]);
    expect(page("tide-tables-chart-3.html").length).toBe(ours.length);
  });

  test("lists the cards of a level ELK cannot lay out, and draws the rest", async () => {
    panel.laidByElk = async (asked) => {
      const layouts = await Levels.prototype.laidByElk.call(panel, asked);
      if (layouts[2]) layouts[2] = { error: "too big" };
      return layouts;
    };
    await save();
    expect(page().match(/<svg class="level/g).length).toBe(7);
    expect(page().match(/<div class="level listed/g).length).toBe(1);
    expect(told[0].body).toEndWith(", 1 level as a list");
  });

  test("draws every level when only a run for several of them fails", async () => {
    const runs = [];
    panel.laidByElk = async (asked) => {
      runs.push(asked.length);
      if (asked.length > 1) throw new Error("took too long");
      return Levels.prototype.laidByElk.call(panel, asked);
    };
    await save();
    expect(runs).toEqual([6, 1, 1, 1, 1, 1, 1, 2, 1, 1]);
    expect(page().match(/<svg class="level/g).length).toBe(8);
    expect(told[0].body).not.toContain("as a list");
  });

  test("keeps to the chart it was asked for when another one comes in view", async () => {
    herdr.pickFolder = async () => {
      panel.chart = readChart(JSON.stringify({ ...raw, project: { name: "Harbour" } }));
      return folder;
    };
    await save();
    expect(files()).toEqual(["tide-tables-chart.html"]);
  });
});

describe("when it does not go through", () => {
  test("writes nothing without a folder, and can be asked again", async () => {
    herdr.pickFolder = async () => null;
    await save();
    expect([files(), told, panel.canSavePage(panel.view())]).toEqual([[], [], true]);
  });

  const failures = {
    "ELK cannot be run": () => (panel.laidByElk = async () => {
      throw new Error("no bun here");
    }),
    "ELK lays out no level": () => (panel.laidByElk = async (asked) => Object.fromEntries(asked.map(({ key }) => [key, { error: "too big" }]))),
    "a file of the page is gone": () => (panel.script = async (name) => join(draw, "gone", name)),
    "a part cannot be written": () => (herdr.writeTextFile = async () => {
      throw new Error("the disk is full");
    }),
    "the folder is gone": () => (herdr.pickFolder = async () => join(folder, "gone")),
  };
  for (const [name, breakIt] of Object.entries(failures)) {
    test(`says why when ${name}, and leaves nothing behind`, async () => {
      breakIt();
      await save();
      expect(told).toMatchObject([{ level: "error", body: expect.stringContaining("The web page could not be saved: ") }]);
      expect([files(), readdirSync(parts), panel.savingPage]).toEqual([[], [], null]);
    });
  }
});

test("saves no page of lists alone when every level is too big to go to ELK with another", async () => {
  const long = "x".repeat(50_000);
  const file = { ...raw.files[0], p: `${long}.ts`, n: long };
  const node = { ...raw.nodes.find((one) => one.kind !== "external"), id: long, parent: null };
  panel.chart = readChart(JSON.stringify({ ...raw, nodes: [node], files: [file], routes: [], links: [] }));
  const runs = [];
  panel.laidByElk = async (asked) => (runs.push(asked.length), Object.fromEntries(asked.map(({ key }) => [key, { error: "too big" }])));
  await save();
  expect(runs).toEqual([1, 1]);
  expect(told).toMatchObject([{ level: "error", body: "The web page could not be saved: too big" }]);
  expect(files()).toEqual([]);
});

describe("in pieces", () => {
  const asked = (length) => ({ length });

  test("ELK gets a few levels at a time, a big one by itself", () => {
    const sizes = (levels) => batchesOf(levels, 3, 1000).map((batch) => batch.length);
    expect(sizes(Array.from({ length: 7 }, () => asked(10)))).toEqual([3, 3, 1]);
    expect(sizes([asked(600), asked(600), asked(5000), asked(10)])).toEqual([1, 1, 1, 1]);
    expect(sizes([])).toEqual([]);
  });

  test("ELK gets no argument Linux refuses, also with names in Japanese", () => {
    const level = { key: "0", name: "潮".repeat(8000) };
    for (const batch of batchesOf(Array.from({ length: 6 }, () => ({ asked: level, length: JSON.stringify(level).length })))) {
      expect(Buffer.byteLength(JSON.stringify(batch.map((one) => one.asked)))).toBeLessThan(128 * 1024);
    }
  });

  test("a page is cut in parts Herdr takes, never through a letter", () => {
    const text = `a${"😀".repeat(5)}b`;
    for (const length of [1, 2, 3, 4]) {
      const cut = partsOf(text, length);
      expect(cut.join("")).toBe(text);
      expect(cut.every((one) => one.isWellFormed())).toBe(true);
    }
    expect(3 * PART_LENGTH).toBeLessThan(MOST_READ);
  });
});

describe("the menu beside the save button", () => {
  const menuOf = () => saveMenu({ t: theme, isOpen: panel.isSaveMenuOpen, cursor: panel.saveMenuCursor, list: panel.saveMenuList, onOpen: (isOpen, cx) => panel.openSaveMenu(isOpen, cx), onPick: (id, cx) => panel.pickSaveWay(id, cx), onKey: (e, cx) => panel.saveMenuKey(e, cx) });

  beforeEach(() => {
    globalThis.window = { paint_path: (_path, color) => element("path", color) };
  });

  test("offers both ways, each with its key, and gives the panel its keys back", () => {
    expect(menuOf().kids).toEqual([]);
    click(menuOf().made[1], "save-ways", plain);
    expect(wordsIn(menuOf())).toEqual(expect.arrayContaining(["Save as a picture", "c", "Save as a web page…", "⇧C"]));
    click(menuOf(), "save-way-picture", plain);
    expect([panel.isSaveMenuOpen, seen]).toEqual([false, ["menu", "panel", "picture"]]);
    click(menuOf().made[1], "save-ways", plain);
    click(menuOf(), "save-way-page", plain);
    expect(panel.isAskingPage()).toBe(true);
  });

  test("opens with no row lit, and enter saves nothing until an arrow lights one", () => {
    const lit = () => ["picture", "page"].filter((id) => called(withId(menuOf(), `save-way-${id}`), "bg").length > 0);
    const press = (key) => panel.saveMenuKey({ key }, plain);
    panel.openSaveMenu(true, plain);
    expect(lit()).toEqual([]);
    press("enter");
    expect([panel.isSaveMenuOpen, panel.isAskingPage(), seen]).toEqual([true, false, ["menu"]]);
    press("down");
    expect(lit()).toEqual(["picture"]);
    panel.openSaveMenu(true, plain);
    expect(lit()).toEqual([]);
  });

  test("goes by the keyboard, and closes with esc or a press beside it", () => {
    const press = (key) => panel.saveMenuKey({ key }, plain);
    panel.openSaveMenu(true, plain);
    press("up");
    expect(panel.saveMenuCursor).toBe(1);
    press("down");
    press("down");
    press("enter");
    expect(panel.isAskingPage()).toBe(true);
    for (const close of [() => press("escape"), () => called(withId(menuOf(), "save-ways-menu"), "on_mouse_down_out")[0][0]({}, plain)]) {
      panel.openSaveMenu(true, plain);
      close();
      expect(panel.isSaveMenuOpen).toBe(false);
    }
  });
});

test("the strips ask, and say how far it is", () => {
  const did = [];
  const strip = pageStrip({ t: theme, words: { ask: "Save it?", detail: "All of it." }, onSave: () => did.push("save"), onCancel: () => did.push("not now") });
  expect(wordsIn(strip)).toEqual(["Save it?", "All of it.", "Save", "Not now"]);
  click(strip, "save-page-yes", plain);
  click(strip, "save-page-no", plain);
  expect(did).toEqual(["save", "not now"]);
  const saving = savingStrip({ t: theme, saving: { name: "Tide Tables", done: 3, total: 8 } });
  expect(wordsIn(saving)).toEqual(["Saving Tide Tables as a web page · 3 of 8 levels"]);
  expect(allIn(saving).some((one) => called(one, "spin").length)).toBe(true);
});
