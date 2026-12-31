import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { allIn, called, click, element, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { Charting } = await import("../mods/chartroom/charting.js");
const { DRAW_WAYS, drawMenu } = await import("../mods/chartroom/drawing.js");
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

const ghosts = () => allIn(body()).filter((one) => String(called(one, "id")[0]?.[0]).startsWith("drawing-ghost-"));
const mapHeight = () => called(withId(body(), "drawing-map"), "h")[0][0];
const STEPS = ["Read", "Find the parts", "Describe every file", "Draw"];

describe("the screen of a project without a chart", () => {
  test("is the drawing at rest: the same map and steps, which start to move when it starts", async () => {
    let answer;
    counting = new Promise((resolve) => (answer = resolve));
    expect(words()).toEqual(expect.arrayContaining(["No chart of tide yet", "Draw the chart", "Pick another project", "Takes a few minutes", ...STEPS]));
    const [height, count] = [mapHeight(), ghosts().length];
    const isMoving = () => ghosts().map((one) => called(one, "loop").length > 0);
    expect([count, new Set(isMoving())]).toEqual([9, new Set([false])]);
    expect(withId(body(), "drawing-light")).toBeUndefined();
    click(body(), "draw", cx);
    await settle();
    expect(words()).toEqual(expect.arrayContaining(["No chart of tide yet", "Starting…", "Pick another project"]));
    expect(new Set(isMoving())).toEqual(new Set([true]));
    click(body(), "draw", cx);
    files = 9;
    answer();
    await settle();
    expect(ran).toEqual(["count", started()]);
    expect(words()).toEqual(expect.arrayContaining(["Drawing the chart of tide", ...STEPS]));
    expect(words()).not.toContain("Pick another project");
    expect([mapHeight(), ghosts().length, new Set(isMoving())]).toEqual([height, count, new Set([true])]);
  });

  test("says that it costs your own Claude a few minutes and what it adds to the project", () => {
    for (const height of [720, 380]) {
      panel.size = { width: 460, height };
      const said = words().join(" ");
      for (const part of ["Takes a few minutes", "Your own Claude", "your subscription", ".chartroom folder that keeps itself out of git"]) expect(said).toContain(part);
    }
  });

  test("shows why the last drawing failed, all of it, and tries again", async () => {
    panel.size = { width: 460, height: 700 };
    const error = "Claude Code ended with 1 and said that it could not read its settings. ".repeat(5).trim();
    panel.progress = { step: "failed", error };
    const reason = allIn(body()).find((one) => one.kids[0] === `The last drawing failed: ${error}`);
    const lines = Math.ceil(error.length / 68);
    expect(called(reason, "max_h")[0][0]).toBeGreaterThanOrEqual(lines * 19);
    expect(words()).not.toContain("Draw the chart");
    files = 9;
    click(body(), "draw", cx);
    await settle();
    expect([words().includes("Drawing the chart of tide"), ran]).toEqual([true, ["count", started()]]);
  });

  test("gives a long reason the room of the cards, and a short one no more than it needs", () => {
    panel.size = { width: 460, height: 700 };
    const rows = (error) => {
      panel.progress = error && { step: "failed", error };
      return ghosts().length / 2;
    };
    expect([rows(null), rows("Not logged in"), rows("x".repeat(400))]).toEqual([4, 4, 3]);
  });

  test("tells why it never began", () => {
    panel.log = "bun: command not found";
    expect(words()).toEqual(expect.arrayContaining(["The last drawing ended before it began: bun: command not found", "Try again"]));
  });

  test("on another machine offers only another project", () => {
    let picks = 0;
    Object.assign(panel, { place: { cwd: "/tide", on: "ship" }, togglePicker: () => (picks += 1) });
    expect(words()).toEqual(["No chart of tide yet", "It is on ship. Drawing a chart needs the project on this computer.", "Pick another project"]);
    click(body(), "pick", cx);
    expect(picks).toBe(1);
  });

  test("without a project offers to pick one", () => {
    let picks = 0;
    Object.assign(panel, { place: { cwd: null, on: null }, log: "left from before", togglePicker: () => (picks += 1) });
    for (const isChecked of [true, false]) {
      panel.isChecked = isChecked;
      expect(words()).toEqual(["No project to chart", "Focus a terminal in a project, or pick one here.", "Pick a project"]);
    }
    panel.place = null;
    expect(words()).toContain("No project to chart");
    click(body(), "pick", cx);
    expect(picks).toBe(1);
  });

  test("gives the panel the keyboard when it opens the list of projects, so its keys work there", () => {
    const happened = [];
    Object.assign(panel, { handle: { focus: () => happened.push("focus") }, togglePicker: () => happened.push("list") });
    for (const progress of [null, unfinished]) {
      panel.progress = progress;
      click(body(), "pick", cx);
      expect(happened.splice(0)).toEqual(["focus", "list"]);
    }
  });

  test("waits until it is known whether there is a chart", () => {
    panel.isChecked = false;
    expect(words()).toEqual(["Looking for a chart…"]);
  });

  test("keeps its buttons in a low panel, without the steps", () => {
    panel.size = { width: 460, height: 380 };
    expect(words()).toEqual(expect.arrayContaining(["Draw the chart", "Pick another project"]));
    expect(withId(body(), "drawing-piece-scan")).toBeUndefined();
    panel.size = { width: 0, height: 0 };
    expect([words().includes("Draw the chart"), ghosts().length]).toEqual([true, 1]);
  });
});

describe("the first drawing of a big project", () => {
  test("shows what it takes before it starts, and starts on Draw it", async () => {
    press("u");
    await settle();
    expect(ran).toEqual(["count"]);
    expect(words()).toEqual(expect.arrayContaining(["tide is a big one", "6,000", "229", "Draw it", "Not now"]));
    click(body(), "draw-big", cx);
    await settle();
    expect(ran).toEqual(["count", started()]);
    expect(words()).toContain("Drawing the chart of tide");
    Object.assign(panel, { isDrawing: false, progress: { step: "failed", error: "Not logged in" } });
    expect(words()).toContain("The last drawing failed: Not logged in");
  });

  test("starts at once when its files could not be counted, and logs what came instead of a number", async () => {
    const logged = spyOn(console, "log").mockImplementation(() => {});
    const lines = [];
    for (const count of ["data was left out\n5200", "", null]) {
      files = count;
      Object.assign(panel, { isDrawing: false, progress: null });
      await panel.draw(cx);
      await settle();
      lines.push(...logged.mock.calls.splice(0).map(([line]) => line));
    }
    logged.mockRestore();
    const why = (words) => `chartroom: the code files in /tide could not be counted: ${words}`;
    expect([lines, ran.filter((one) => one !== "count")]).toEqual([[why("data was left out\n5200"), why("it ended with 0"), why("it ended with 4")], [started(), started(), started()]]);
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

test("the menu beside Update opens with no row lit, and enter draws nothing until an arrow lights one", () => {
  const picked = [];
  Object.assign(panel, { drawMenuList: { focus() {} }, draw: () => picked.push("update"), askAgain: () => picked.push("scratch") });
  const menu = () => drawMenu({ t: theme, isOpen: panel.isDrawMenuOpen, cursor: panel.drawMenuCursor, list: panel.drawMenuList });
  const lit = () => DRAW_WAYS.map((way) => way.id).filter((id) => called(withId(menu(), `draw-way-${id}`), "bg").length > 0);
  const press = (key) => panel.drawMenuKey({ key }, { notify() {}, stop_propagation() {} });
  panel.openDrawMenu(true, cx);
  expect(lit()).toEqual([]);
  press("enter");
  expect([panel.isDrawMenuOpen, picked]).toEqual([true, []]);
  press("up");
  expect(lit()).toEqual([DRAW_WAYS.at(-1).id]);
  press("down");
  expect(lit()).toEqual([DRAW_WAYS[0].id]);
  press("enter");
  expect([panel.isDrawMenuOpen, picked]).toEqual([false, ["update"]]);
});
