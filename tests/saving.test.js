import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { layOutLevels } from "../draw/lay.js";
import { impactOf, impactOn } from "../mods/chartroom/impact-model.js";
import { elkLevel } from "../mods/chartroom/layout.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { longestSide, markFor, pictureName, Saving, showPicture } = await import("../mods/chartroom/saving.js");

const { Changes } = await import("../mods/chartroom/changes.js");

const raw = JSON.parse(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const chart = readChart(JSON.stringify(raw));
const COLORS = ["chrome", "background", "raised", "selected", "border", "foreground", "muted", "dim", "accent", "done"];
const hasConverter = Boolean(Bun.which("sips"));
const BOTH = hasConverter ? ["png", "svg"] : ["svg"];
const layouts = {};
let folder;
let panel;
let told;
let kept;

beforeAll(async () => {
  Object.assign(layouts, await layOutLevels([null, "api", "api.store"].map((focus) => elkLevel(String(focus), levelOf(chart, focus), "DOWN"))));
});

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "chartroom-picture-"));
  told = [];
  kept = {};
  Object.assign(herdr, {
    exec: async (command, args) => {
      const done = Bun.spawnSync([command, ...args]);
      return { code: done.exitCode, stdout: done.stdout.toString(), stderr: done.stderr.toString() };
    },
    notify: (one) => void told.push(one),
    pickFolder: async () => folder,
    readTextFile: async (path) => (path.startsWith("/app/") ? '<svg viewBox="0 0 24 24"><path d="M4 4h16"/></svg>' : existsSync(path) ? readFileSync(path, "utf8") : null),
    writeTextFile: async (path, text, expected) => {
      if ((existsSync(path) ? readFileSync(path, "utf8") : null) !== expected) throw new Error("changed meanwhile");
      writeFileSync(path, text);
    },
    setShared: (key, value) => void (kept[key] = value),
    shared: (key) => kept[key] ?? null,
    theme: () => Object.fromEntries(COLORS.map((name, index) => [name, `#${String(index + 1).repeat(6)}`])),
  });
  panel = Object.assign(new Saving(), {
    chart, focus: null, selected: null, dive: null, shownAnswer: null, asks: [], impactResult: null,
    view: () => ({ level: levelOf(chart, panel.focus), elk: layouts[String(panel.focus)], laid: { lines: [], cards: [{}] } }),
    direction: () => "DOWN", lighted: () => new Set(), asksHere: () => panel.asks,
    liveImpact: () => (panel.impactResult ? { source: panel.selected, result: panel.impactResult } : null),
    changesOn: Changes.prototype.changesOn, areChangesOn: Changes.prototype.areChangesOn,
    impactHere: (level) => (panel.impactResult ? impactOn(chart, level, panel.impactResult) : null),
  });
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));
afterAll(resetHerdr);

async function save() {
  let work = null;
  const cx = { notify() {}, timer: { after: (_ms, go) => setTimeout(go, 0) }, spawn: (run) => void (work = run(cx)) };
  panel.savePicture(cx);
  await work;
}

const files = () => readdirSync(folder).sort();
const named = (...names) => names.flatMap((name) => BOTH.map((end) => `${name}.${end}`)).sort();

describe("saving the level in view", () => {
  test("writes it where you choose, and says so with a way to it", async () => {
    await save();
    expect(files()).toEqual(named("tide-tables-whole-app"));
    expect(readFileSync(join(folder, "tide-tables-whole-app.svg"), "utf8")).toStartWith("<svg ");
    expect(told).toMatchObject([{ level: "success", title: hasConverter ? "Saved as SVG and PNG" : "Saved as SVG", action: { name: "chartroom.picture" } }]);
    expect(told[0].body).toContain("tide-tables-whole-app");
    expect(Object.values(kept)).toEqual([join(folder, `tide-tables-whole-app.${BOTH[0]}`)]);
    expect(panel.isSavingPicture).toBe(false);
  });

  test.if(hasConverter)("makes the PNG three times as large, with the shape of the picture", async () => {
    await save();
    const svg = readFileSync(join(folder, "tide-tables-whole-app.svg"), "utf8");
    const [, width, height] = /width="(\d+)" height="(\d+)"/.exec(svg).map(Number);
    const png = readFileSync(join(folder, "tide-tables-whole-app.png"));
    expect(Math.max(png.readUInt32BE(16), png.readUInt32BE(20))).toBe(3 * Math.max(width, height));
    expect(png.readUInt32BE(16) / png.readUInt32BE(20)).toBeCloseTo(width / height, 2);
  });

  test("replaces the same picture when it is saved again", async () => {
    await save();
    const before = readFileSync(join(folder, "tide-tables-whole-app.svg"), "utf8");
    herdr.theme = () => Object.fromEntries(COLORS.map((name) => [name, "#abcdef"]));
    await save();
    expect(files()).toEqual(named("tide-tables-whole-app"));
    expect(readFileSync(join(folder, "tide-tables-whole-app.svg"), "utf8")).not.toBe(before);
  });

  test.if(hasConverter)("knows its own PNG when the SVG is gone, and the other way around", async () => {
    await save();
    rmSync(join(folder, "tide-tables-whole-app.svg"));
    await save();
    rmSync(join(folder, "tide-tables-whole-app.png"));
    await save();
    expect(files()).toEqual(named("tide-tables-whole-app"));
  });

  for (const end of ["svg", "png"]) {
    test(`leaves a ${end.toUpperCase()} of someone else alone, and takes the next number`, async () => {
      const theirs = join(folder, `tide-tables-whole-app.${end}`);
      writeFileSync(theirs, "<svg>mine</svg>");
      await save();
      await save();
      expect(readFileSync(theirs, "utf8")).toBe("<svg>mine</svg>");
      expect(files()).toEqual([...named("tide-tables-whole-app-2"), `tide-tables-whole-app.${end}`].sort());
    });
  }

  test("leaves a link alone, also one that leads nowhere", async () => {
    symlinkSync(join(folder, "gone.svg"), join(folder, "tide-tables-whole-app.svg"));
    await save();
    expect(files()).toEqual([...named("tide-tables-whole-app-2"), "tide-tables-whole-app.svg"].sort());
  });

  test("gives another level, a picked card, an impact and an answer a name of their own", async () => {
    await save();
    panel.focus = "api";
    await save();
    Object.assign(panel, { focus: null, selected: "n:api" });
    await save();
    panel.impactResult = impactOf(chart, "n:api");
    await save();
    panel.impactResult = impactOf(chart, "n:api", { direction: "uses" });
    await save();
    Object.assign(panel, { impactResult: null, asks: [{ id: "q", question: "Who sends the mail?" }], shownAnswer: "q" });
    await save();
    expect(files()).toEqual(named("tide-tables-whole-app", "tide-tables-inside-server", "tide-tables-whole-app-server", "tide-tables-whole-app-impact-server", "tide-tables-whole-app-uses-server", "tide-tables-whole-app-answer-who-sends-the-mail"));
    expect(readFileSync(join(folder, "tide-tables-whole-app-uses-server.svg"), "utf8")).toContain("What Server relies on");
  });

  test("keeps the answers to one question about two cards apart, and each replaces its own", async () => {
    const ask = (id, card) => ({ id, card, question: "How does it work?" });
    const saved = "tide-tables-whole-app-answer-how-does-it-work";
    Object.assign(panel, { asks: [ask("1", "n:api"), ask("2", "n:site")] });
    for (const [selected, shownAnswer] of [["n:api", "1"], ["n:site", "2"], ["n:api", "1"], ["n:site", "2"]]) {
      Object.assign(panel, { selected, shownAnswer });
      await save();
    }
    expect(files()).toEqual(named(saved, `${saved}-2`));
  });

  test("keeps two answers to the same words on one card apart, and each replaces its own", async () => {
    const ask = (id) => ({ id, card: "n:api", question: "And why?" });
    Object.assign(panel, { selected: "n:api", asks: [ask("1"), ask("2")] });
    for (const shownAnswer of ["1", "2", "1", "2"]) {
      panel.shownAnswer = shownAnswer;
      await save();
    }
    expect(files()).toEqual(named("tide-tables-whole-app-answer-and-why", "tide-tables-whole-app-answer-and-why-2"));
  });

  test("keeps an impact with Direct only apart from one with all steps, says so, and each replaces its own", async () => {
    panel.selected = "n:db";
    for (const direction of ["usedBy", "uses"]) {
      panel.impactResult = impactOf(chart, "n:db", { direction });
      for (const isDirectOnly of [false, true, false, true]) {
        panel.impactDirectOnly = isDirectOnly;
        await save();
      }
    }
    const [impact, uses] = ["tide-tables-whole-app-impact-database", "tide-tables-whole-app-uses-database"];
    expect(files()).toEqual(named(impact, `${impact}-direct-only`, uses, `${uses}-direct-only`));
    const titleOf = (name) => /<title>(.*?)<\/title>/.exec(readFileSync(join(folder, `${name}.svg`), "utf8"))[1];
    expect([titleOf(impact), titleOf(`${impact}-direct-only`)]).toEqual([expect.stringContaining("Impact of Database"), expect.stringContaining("Impact of Database, direct only")]);
    expect(titleOf(impact)).not.toContain("direct only");
    expect(titleOf(`${uses}-direct-only`)).toContain("What Database relies on, direct only");
  });

  test("names the impact of a file as the panel does, on its own level and on one that does not show it", async () => {
    for (const [focus, place] of [["api.store", "inside-storage"], [null, "whole-app"]]) {
      Object.assign(panel, { focus, selected: "f:api/src/store/db.ts", impactResult: impactOf(chart, "f:api/src/store/db.ts") });
      await save();
      const svg = readFileSync(join(folder, `tide-tables-${place}-impact-database-client.svg`), "utf8");
      expect(svg).toMatch(/<title>[^<]*: Impact of Database client<\/title>/);
    }
  });

  test("marks a picture without an answer or Direct only as it always did, so an older one is still replaced", async () => {
    await save();
    const svg = readFileSync(join(folder, "tide-tables-whole-app.svg"), "utf8");
    expect(svg).toContain(markFor([":", "Tide Tables", "Tide Tables", ""]));
  });

  test("keeps the pictures of two projects with a chart of the same name apart, also on two machines", async () => {
    for (const [at, on] of [["/code/tide", null], ["/code/tide-fix", null], ["/code/tide", "laptop"], ["/code/tide", null]]) {
      Object.assign(panel, { folder: at, chartOn: on });
      await save();
    }
    expect(files()).toEqual(named("tide-tables-whole-app", "tide-tables-whole-app-2", "tide-tables-whole-app-3"));
  });

  test("keeps a picture with what is new apart from one without", async () => {
    panel.chart = readChart(JSON.stringify({ ...raw, changes: [{ p: "api/src/index.ts", c: "changed" }] }));
    panel.view = () => ({ level: levelOf(panel.chart, panel.focus), elk: layouts[String(panel.focus)], laid: { lines: [], cards: [{}] } });
    await save();
    panel.selected = "n:api";
    await save();
    kept["chartroom.changesHidden"] = true;
    await save();
    expect(files()).toEqual(named("tide-tables-whole-app-server", "tide-tables-whole-app-server-what-is-new", "tide-tables-whole-app-what-is-new"));
    const saved = (name) => readFileSync(join(folder, `tide-tables-whole-app-server${name}.svg`), "utf8");
    expect(saved("-what-is-new")).toContain("New since the last drawing");
    expect(saved("-what-is-new")).toContain("1 changed");
    expect(saved("")).not.toMatch(/New since|1 changed/);
  });

  test("names a picture as before on a level with nothing new on it", async () => {
    panel.chart = readChart(JSON.stringify({ ...raw, changes: [{ p: "jobs/fetch.py", c: "changed" }] }));
    panel.focus = "api";
    await save();
    expect(files()).toEqual(named("tide-tables-inside-server"));
  });

  test("writes the level that was in view when you pressed the key", async () => {
    herdr.pickFolder = async () => {
      panel.focus = "api";
      return folder;
    };
    await save();
    expect(files()).toEqual(named("tide-tables-whole-app"));
  });
});

describe("when it does not go through", () => {
  test("writes nothing without a folder, and can be asked again", async () => {
    herdr.pickFolder = async () => null;
    await save();
    expect([files(), told, panel.isSavingPicture]).toEqual([[], [], false]);
  });

  test("says why, and can be asked again", async () => {
    herdr.writeTextFile = async () => {
      throw new Error("the disk is full");
    };
    await save();
    expect(told).toMatchObject([{ level: "error", body: "The picture could not be saved: the disk is full" }]);
    expect(panel.isSavingPicture).toBe(false);
  });

  test("keeps the SVG when there is no PNG to make", async () => {
    const exec = herdr.exec;
    herdr.exec = async (command, args) => (args[2] === "png" ? { code: 3, stdout: "", stderr: "" } : exec(command, args));
    await save();
    expect(files()).toEqual(["tide-tables-whole-app.svg"]);
    expect(told).toMatchObject([{ level: "success", title: "Saved as SVG" }]);
  });

  test("asks for one folder at a time, and not on the way into a card or without lines", () => {
    let asked = 0;
    herdr.pickFolder = () => new Promise(() => void (asked += 1));
    save();
    save();
    expect(asked).toBe(1);
    const view = panel.view();
    expect(panel.canSavePicture(view)).toBe(false);
    panel.isSavingPicture = false;
    expect(panel.canSavePicture(view)).toBe(true);
    expect(panel.canSavePicture({ ...view, laid: { cards: [{}] } })).toBe(false);
    expect(panel.canSavePicture({ ...view, laid: null })).toBe(false);
    expect(panel.canSavePicture(null)).toBe(false);
    panel.dive = {};
    expect(panel.canSavePicture(view)).toBe(false);
  });
});

describe("the click on the message", () => {
  test("shows the file that was saved last", async () => {
    await save();
    const ran = [];
    herdr.exec = async (command, args) => (ran.push(args.at(-1)), { code: 0, stdout: "", stderr: "" });
    await showPicture();
    expect(ran).toEqual(Object.values(kept));
  });

  test("says when it is gone, and does nothing before the first picture", async () => {
    await showPicture();
    expect(told).toEqual([]);
    await save();
    const [path] = Object.values(kept);
    renameSync(path, `${path}.moved`);
    told = [];
    await showPicture();
    expect(told).toMatchObject([{ level: "warning", body: expect.stringContaining("moved or deleted") }]);
    herdr.exec = async () => {
      throw new Error("no shell");
    };
    await showPicture();
    expect(told.at(-1).body).toContain("no shell");
  });
});

describe("names and sizes", () => {
  test("keep letters of any language, and nothing a path could trip over", () => {
    expect(pictureName(["Tide Tables", "inside", "../../Größe & 潮汐"])).toBe("tide-tables-inside-größe-潮汐");
    expect(pictureName(["///", "…"])).toBe("chart");
    expect(Buffer.byteLength(`${pictureName(["潮".repeat(200)])}-99.svg`)).toBeLessThan(255);
    expect(markFor(["a", "b"])).not.toBe(markFor(["ab"]));
  });

  test("keep a very large level within what a picture can be", () => {
    expect(longestSide('<svg xmlns="x" width="900" height="600" viewBox="0 0 900 600">')).toBe(2700);
    const side = longestSide('<svg xmlns="x" width="9000" height="6000" viewBox="0 0 9000 6000">');
    expect((side * side * 6000) / 9000).toBeLessThanOrEqual(40.1e6);
  });
});

describe("the button in the tab bar", () => {
  test("shows the picture on the message's click, and keeps listening when that fails", async () => {
    const { default: Chartroom } = await import("../mods/chartroom/main.js");
    const button = new Chartroom();
    const commands = ["chartroom.picture", "picture", "full"];
    const did = [];
    kept = { "chartroom.picture": "/tide/gone.png" };
    herdr.exec = async () => {
      throw new Error("no shell");
    };
    herdr.nextCommand = () => (commands.length ? Promise.resolve(commands.shift()) : new Promise(() => {}));
    button.toggleFullSize = () => did.push("full size");
    button.passFocus({ spawn: (run) => void run(), timer: { every() {} } });
    await Bun.sleep(5);
    expect(did).toEqual(["full size"]);
    expect(told.length).toBe(2);
  });
});
