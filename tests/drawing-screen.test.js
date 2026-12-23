import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { called, click, element, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { Charting } = await import("../mods/chartroom/charting.js");
const { HeaderView } = await import("../mods/chartroom/header-view.js");
const { DetailsView } = await import("../mods/chartroom/details-view.js");
const { Keys } = await import("../mods/chartroom/keys.js");
const { COUNT_FILES, START_DRAW } = await import("../mods/chartroom/find.js");

const theme = { ...Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent", "solid", "solid_foreground", "working", "blocked"].map((name) => [name, `#${name}`])), foreground: "#eeeeef", accent: "#96b2d7", working: "#e5c07b" };
const settle = () => Bun.sleep(0);
const parts = [{ label: "Booking site", kind: "ui", files: 412, done: 412, isNow: false }, { label: "API", kind: "service", files: 516, done: 200, isNow: true }];
const unfinished = { step: "stopped", parts, kept: 612, files: 928, startedAt: "2026-01-01T10:00:00Z", updatedAt: "2026-01-01T10:04:00Z" };

class Panel {}
for (const mixin of [Charting, Keys, HeaderView, DetailsView]) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

let panel;
let ran;
let files;
let counting;
const cx = { notify() {}, spawn: (work) => void work(cx) };
const hadWindow = globalThis.window;

beforeAll(() => {
  globalThis.window = { paint_path: () => element("path") };
});
afterAll(() => {
  if (hadWindow === undefined) delete globalThis.window;
  else globalThis.window = hadWindow;
  resetHerdr();
});

beforeEach(() => {
  resetHerdr();
  ran = [];
  files = 6000;
  counting = null;
  herdr.exec = async (command, args) => {
    const out = (stdout, code = 0) => ({ code, stdout, stderr: "" });
    if (command === "git") return out("/tide\n");
    if (args[1] === COUNT_FILES) {
      ran.push("count");
      await counting;
      return files === null ? out("", 4) : out(`${files}\n`);
    }
    if (args[1] === START_DRAW) ran.push(["draw", ...args.slice(3)]);
    return out("started\n");
  };
  panel = Object.assign(new Panel(), {
    place: { cwd: "/tide", on: null }, context: "tide", folder: null, kind: "none", chart: null, progress: null, log: "", isDrawing: false, isChecked: true, big: null, size: { width: 1100, height: 720 }, checkout: "/chartroom",
    isOldChartShown: false, handle: { focus() {} }, hidden: 0, hide() { this.hidden += 1; }, liveImpact: () => null, togglePicker() {},
  });
});

const body = () => panel.body(theme, null, cx);
const words = () => wordsIn(body());
const press = (key) => panel.onKey({ key, modifiers: {} }, { ...cx, stop_propagation() {} });
const started = (flag = "") => ["draw", "/tide", "/chartroom/draw/draw.js", flag];

describe("the first drawing of a big project", () => {
  test("shows what it takes before it starts, and starts on Draw it", async () => {
    press("u");
    await settle();
    expect(ran).toEqual(["count"]);
    expect(words()).toEqual(expect.arrayContaining(["tide is a big one", "6,000", "151", "Draw it", "Not now"]));
    click(body(), "draw-big", cx);
    await settle();
    expect(ran).toEqual(["count", started()]);
    expect(words()).toContain("Drawing the chart of tide");
    Object.assign(panel, { isDrawing: false, progress: { step: "failed", error: "Not logged in" } });
    expect(words()).toContain("The last drawing failed: Not logged in");
  });

  test("leaves the panel as it was on Not now, by a click and by esc", async () => {
    const before = words();
    for (const leave of [() => click(body(), "leave-big", cx), () => press("escape")]) {
      press("u");
      await settle();
      expect(words()).toContain("Not now");
      leave();
      expect(words()).toEqual(before);
    }
    expect([ran, panel.hidden]).toEqual([["count", "count"], 0]);
    press("escape");
    expect(panel.hidden).toBe(1);
  });

  test("starts on enter, and a second u does not start it by accident", async () => {
    press("u");
    await settle();
    press("u");
    await settle();
    expect(ran).toEqual(["count"]);
    press("enter");
    await settle();
    expect(ran).toEqual(["count", started()]);
  });

  test("shows no card on the project the panel moved to meanwhile, and starts nothing", async () => {
    let answer;
    counting = new Promise((resolve) => (answer = resolve));
    press("u");
    await settle();
    panel.context = "another";
    answer();
    await settle();
    expect([panel.big, ran, panel.isStarting]).toEqual([null, ["count"], false]);
  });
});

describe("a drawing that needs no card", () => {
  test("starts at once up to 5,000 files, and when the files cannot be counted", async () => {
    for (const count of [5000, null]) {
      files = count;
      panel.isDrawing = false;
      press("u");
      await settle();
      expect(ran.splice(0)).toEqual(["count", started()]);
    }
  });

  test("is an update, one from scratch, and one that goes on", async () => {
    panel.kind = "chartroom";
    panel.draw(cx);
    await settle();
    panel.isDrawing = false;
    panel.draw(cx, { isFresh: true });
    await settle();
    Object.assign(panel, { isDrawing: false, kind: "none", progress: unfinished });
    panel.draw(cx);
    await settle();
    expect(ran).toEqual([started("--update"), started("--fresh"), started()]);
  });
});

describe("the drawing screen", () => {
  test("shows each part with how far it is", () => {
    Object.assign(panel, { folder: "/tide", isDrawing: true, progress: { ...unfinished, step: "describe", done: 100, total: 416, describingSince: "2026-01-01T10:02:00Z" } });
    expect(words()).toEqual(expect.arrayContaining(["Claude is describing every file: 612 of 928.", "Booking site", "412 files", "API", "200 of 516 files", "71%", "about 6 min left"]));
    expect(called(withId(body(), "drawing-fill-1"), "w")[0][0]).toStartWith("38.7");
  });

  test("is there before the drawing has written anything", () => {
    Object.assign(panel, { folder: "/tide", isDrawing: true, progress: null });
    expect(words()).toEqual(expect.arrayContaining(["Drawing the chart of tide", "Starting.", "0%", "Describe every file"]));
  });

  test("lets the parts fade in once, when they are first seen", () => {
    Object.assign(panel, { folder: "/tide", isDrawing: true, progress: { ...unfinished, step: "describe", done: 0, total: 316 } });
    const opacity = () => called(withId(body(), "drawing-part-0"), "opacity")[0][0];
    const later = [];
    const waiting = { ...cx, spawn: (work) => later.push(work) };
    expect(called(withId(panel.body(theme, null, waiting), "drawing-part-0"), "opacity")).toEqual([[0]]);
    later.splice(0).forEach((work) => work(cx));
    expect([opacity(), later.length]).toEqual([1, 0]);
  });

  test("after a stop keeps the map, and goes on from there", async () => {
    Object.assign(panel, { folder: "/tide", progress: unfinished });
    expect(words()).toEqual(expect.arrayContaining(["The drawing was stopped", "612 of 928 files are described and kept.", "Booking site", "Go on from here"]));
    click(body(), "draw", cx);
    await settle();
    expect(ran).toEqual([started()]);
  });

  test("takes the chart's place while drawing again from scratch, with the old chart one press away", () => {
    const chart = { name: "Tide Tables", nodes: new Map() };
    Object.assign(panel, { folder: "/tide", kind: "chartroom", chart, isDrawing: true, isOldChartShown: false, progress: { ...unfinished, step: "describe", isFresh: true, done: 0, total: 316 }, view: () => ({ level: { focus: null } }), up: () => false });
    expect(panel.isChartHidden()).toBe(true);
    expect(words()).toEqual(expect.arrayContaining(["Drawing Tide Tables again", "See the chart", "Stop", "API"]));
    press("escape");
    expect([panel.isChartHidden(), panel.hidden]).toEqual([false, 0]);
    panel.onKey({ key: "u", modifiers: { shift: true } }, { ...cx, stop_propagation() {} });
    expect(panel.isChartHidden()).toBe(true);
    click(body(), "see-chart", cx);
    expect(panel.isChartHidden()).toBe(false);
  });

  test("shows an update by what changed, those parts first", () => {
    const changed = [{ label: "Booking site", kind: "ui", files: 412, changed: 0, done: 412, isNow: false }, { label: "API", kind: "service", files: 516, changed: 4, done: 513, isNow: true }];
    Object.assign(panel, { folder: "/tide", kind: "chartroom", chart: { name: "Tide Tables" }, isDrawing: true, progress: { step: "describe", isUpdate: true, done: 1, total: 4, kept: 925, files: 928, parts: changed, startedAt: "2026-01-01T10:00:00Z" } });
    expect(panel.isChartHidden()).toBe(true);
    const shown = words();
    expect(shown).toEqual(expect.arrayContaining(["Updating Tide Tables", "See the chart", "Claude is describing what changed: 1 of 4 files.", "1 of 4 changed files", "nothing changed", "49%", "Describe what changed"]));
    expect(shown.indexOf("API")).toBeLessThan(shown.indexOf("Booking site"));
    expect(called(withId(body(), "drawing-fill-0"), "w")[0][0]).toBe("25%");
    expect(called(withId(body(), "drawing-fill-1"), "w")[0][0]).toBe("0%");
  });

  test("comes up when an update starts", async () => {
    Object.assign(panel, { folder: "/tide", kind: "chartroom", chart: { name: "Tide Tables" }, view: () => ({ level: { focus: null } }) });
    press("u");
    await settle();
    expect([ran, panel.isChartHidden()]).toEqual([[started("--update")], true]);
    expect(words()).toContain("Updating Tide Tables");
  });

  test("makes way for the chart once a first drawing has written it", () => {
    Object.assign(panel, { chart: { name: "Tide Tables" }, isDrawing: true, progress: { step: "build", isUpdate: false, isFresh: false } });
    expect(panel.isChartHidden()).toBe(false);
  });

  test("is back when the next one from scratch starts, whatever was in view before", async () => {
    Object.assign(panel, { folder: "/tide", kind: "chartroom", chart: { name: "Tide Tables" }, isOldChartShown: true });
    panel.draw(cx, { isFresh: true });
    await settle();
    expect(panel.isChartHidden()).toBe(true);
  });

  test("is not shown for a chart that was finished, or on a project that is elsewhere without a way to draw", () => {
    Object.assign(panel, { folder: "/tide", progress: { ...unfinished, step: "done" } });
    expect(words()).toContain("Draw the chart");
    Object.assign(panel, { place: { cwd: "/tide", on: "ship" }, progress: unfinished });
    expect(words()).not.toContain("Go on from here");
  });
});
