import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, click, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const mixins = await Promise.all(["viewport", "levels", "details-view", "charting", "saving", "page-saving", "changes", "keys"].map((file) => import(`../mods/chartroom/${file}.js`)));
const { keysStrip } = await import("../mods/chartroom/keys-view.js");

const text = readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8");
const theme = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent"].map((name) => [name, `#${name}`]));
const LAID = { cards: [{ id: "n:api" }], lines: [], width: 800, height: 400, zoom: 1 };
const EVENT = { "↑": "up", "↓": "down", "↵": "enter", "⌫": "backspace", "−": "-", esc: "escape", "⇧U": "u", "⇧C": "c" };
const FILE = "f:api/src/routes/tides.ts";

class Panel {}
for (const mixin of mixins.flatMap((one) => Object.values(one)).filter((one) => typeof one === "function" && one.prototype)) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

let panel;
let did;
const cx = { notify: () => did.push("notify"), spawn() {}, timer: { after() {} }, stop_propagation: () => did.push("stopped") };
const note = (name) => () => void did.push(name);

beforeEach(() => {
  resetHerdr();
  did = [];
  panel = Object.assign(new Panel(), {
    chart: readChart(text), kind: "chartroom", folder: "/tide", place: { cwd: "/tide", on: null }, size: { width: 1100, height: 700 }, focus: null, selected: null,
    isPicking: false, isSearching: false, isTyping: false, isDrawing: false, isKeysOpen: false, isAskingAgain: false, isOldChartShown: false, detailsFolded: false,
    big: null, progress: null, explanation: null, statusNote: "", memo: { laid: LAID }, pan: { x: 0, y: 0 }, viewSize: { width: 700, height: 600 }, projects: () => [], impactOn: null, question: { focus: note("a") }, handle: { focus: note("focus") },
    view: () => viewNow(), cardOf: (view, id) => [...view.level.inside, ...view.level.outside].find((card) => card.id === id) ?? null, editorPlace: () => ({}), liveImpact: () => panel.impactOn,
    step: note("↑↓"), light() {}, explainSoon: (_cx, isAsked) => isAsked && did.push("e"), open: note("↵"), up: () => (did.push("⌫"), panel.focus !== null), toggleImpact: note("i"), hideImpact: note("hide"), openFile: note("o"),
    togglePicker: note("p"), openSearch: note("/"), openFullSize: note("f"), draw: note("u"), stop: note("s"), askAgain: note("⇧U"), dropAgain: note("not now"), openModels: note("m"), foldDetails: note("d"),
    zoomTo: note("zoom"), savePicture: note("c"), askPage: note("⇧C"), hide: note("hide panel"), goHome: note("h"), leaveBig: note("not now"), showOldChart: note("other chart"),
  });
});
afterAll(resetHerdr);

const viewNow = () => (panel.chart ? { level: levelOf(panel.chart, panel.focus), laid: LAID } : null);
const shown = () => (panel.chart && !panel.isChartHidden() ? viewNow() : null);
const over = () => keysStrip(panel.overChart(theme, shown()));
const list = () => withId(over(), "keys");
const button = () => allIn(over()).find((one) => one.kind === "Popup").made[1];
const press = (key, more = {}) => panel.onKey({ key, modifiers: {}, ...more }, cx);
const rows = () => allIn(list()).filter((one) => called(one, "h")[0]?.[0] === 24).map((row) => {
  const [caps, words] = row.kids;
  return { keys: wordsIn(caps), words: wordsIn(words)[0], works: called(row, "opacity").length === 0 };
});
const works = () => Object.fromEntries(rows().map((row) => [row.keys.join(""), row.works]));
const open = () => {
  panel.isKeysOpen = true;
};

test("a unfolds the details before it puts the cursor in the question, which is in them", () => {
  press("a");
  panel.detailsFolded = true;
  press("a");
  expect(did.filter((one) => one !== "notify" && one !== "stopped")).toEqual(["a", "d", "a"]);
});

describe("the ? in the corner", () => {
  test("opens the keys with a click, and keeps the press from the chart", () => {
    expect(list()).toBeUndefined();
    called(button(), "on_mouse_down")[0][1]({}, cx);
    expect(did).toEqual(["focus", "stopped"]);
    click(button(), "all-keys", cx);
    expect(wordsIn(list())).toContain("Get around");
  });

  test("opens and closes with ?, also where it takes another key than /", () => {
    press("?");
    expect(list()).toBeDefined();
    did = [];
    press(",", { key_char: "?", modifiers: { shift: true } });
    expect(list()).toBeUndefined();
    expect(did).toContain("stopped");
    press("/", { key_char: "?", modifiers: { shift: true } });
    expect(list()).toBeDefined();
    expect(did).not.toContain("/");
  });

  test("closes with esc or a press beside it, and nothing else happens", () => {
    open();
    press("escape");
    expect(list()).toBeUndefined();
    open();
    called(list(), "on_mouse_down_out")[0][0]({}, cx);
    expect(list()).toBeUndefined();
    expect(did.filter((one) => one !== "notify" && one !== "stopped")).toEqual([]);
    press("escape");
    expect(did).toContain("hide panel");
  });

  test("closes when another key does its work", () => {
    open();
    press("d");
    expect(did).toContain("d");
    expect(list()).toBeUndefined();
  });

  test("leaves ? to the question, the search and the project list", () => {
    for (const mode of ["isTyping", "isSearching", "isPicking"]) {
      panel[mode] = true;
      press("?");
      expect(panel.isKeysOpen).toBe(false);
      panel[mode] = false;
    }
  });

  test("holds the wheel from the chart while the keys are open", () => {
    const wheel = () => panel.wheel({ delta: { x: 0, y: 10 }, modifiers: { shift: true } }, cx);
    open();
    wheel();
    expect(panel.pan).toEqual({ x: 0, y: 0 });
    panel.isKeysOpen = false;
    wheel();
    expect(panel.pan.y).toBe(-10);
  });
});

describe("the list of keys", () => {
  const states = {
    "nothing picked": () => {},
    "a part picked": () => Object.assign(panel, { selected: "n:api" }),
    "a file picked": () => Object.assign(panel, { focus: "api.routes", selected: FILE }),
    "an impact on": () => Object.assign(panel, { selected: "n:api", impactOn: {} }),
    "an update beside the old chart": () => Object.assign(panel, { isDrawing: true, isOldChartShown: true, progress: { step: "scan", isUpdate: true } }),
    "an update": () => Object.assign(panel, { isDrawing: true, progress: { step: "scan", isUpdate: true } }),
    "no chart": () => Object.assign(panel, { chart: null, kind: "none" }),
    "a first drawing": () => Object.assign(panel, { chart: null, kind: "none", isDrawing: true }),
    "a big project": () => Object.assign(panel, { chart: null, kind: "none", big: { files: 6000 } }),
  };

  for (const [name, setUp] of Object.entries(states)) {
    test(`with ${name}, shows no key as working that does nothing`, () => {
      setUp();
      open();
      const working = rows().filter((row) => row.works).flatMap((row) => row.keys);
      expect(working.length).toBeGreaterThan(2);
      for (const key of working) {
        did = [];
        press(EVENT[key] ?? key, { modifiers: { shift: key.startsWith("⇧") } });
        expect([key, did.filter((one) => one !== "notify" && one !== "stopped").length > 0]).toEqual([key, true]);
      }
    });
  }

  test("dims what does nothing now", () => {
    open();
    expect(works()).toMatchObject({ "↑↓": true, "↵": false, "⌫": false, e: false, i: false, o: false, a: true, u: true, "⇧U": true, s: false });
    states["a file picked"]();
    expect(works()).toMatchObject({ "↵": false, "⌫": true, e: true, i: true, o: true });
    panel.explanation = { status: "done" };
    expect(works().e).toBe(false);
    panel.place = { cwd: "/tide", on: "far" };
    expect(works()).toMatchObject({ a: false, m: false, u: false, "⇧U": false, c: true });
    panel.isSavingPicture = true;
    expect(works()).toMatchObject({ c: false, "⇧C": true });
    panel.savingPage = {};
    expect(works()["⇧C"]).toBe(false);
  });

  test("says what a key does now", () => {
    states["an update beside the old chart"]();
    Object.assign(panel, { impactOn: {}, detailsFolded: true });
    open();
    const words = Object.fromEntries(rows().map((row) => [row.keys.join(""), row.words]));
    expect(words).toMatchObject({ i: "Hide the impact", d: "Show the details", "⇧U": "See the drawing", 0: "Fit the width or all of it", esc: "Back, then close" });
    expect(works()).toMatchObject({ u: false, s: true, "⇧U": true });
  });

  test("tells c from ⇧C, and drops the question about a web page with esc before anything else", () => {
    press("c");
    press("c", { modifiers: { shift: true } });
    expect(did.filter((one) => /c$/i.test(one))).toEqual(["c", "⇧C"]);
    Object.assign(panel, { pageAsked: { chart: panel.chart }, impactOn: {} });
    did = [];
    press("escape");
    expect([panel.pageAsked, did.includes("hide")]).toEqual([null, false]);
    press("escape");
    expect(did).toContain("hide");
  });

  test("leaves every key to the menu beside the save button while it is open", () => {
    panel.isSaveMenuOpen = true;
    did = [];
    for (const key of ["c", "escape", "enter", "d"]) press(key);
    expect(did).toEqual([]);
  });

  test("has w only on a chart that says what is new, with what it does now", () => {
    const words = () => rows().find((row) => row.keys[0] === "w")?.words;
    const kept = new Map();
    Object.assign(herdr, { shared: (key) => kept.get(key), setShared: (key, value) => void kept.set(key, value) });
    open();
    expect(words()).toBeUndefined();
    panel.isKeysOpen = false;
    did = [];
    press("w");
    expect([kept.size, did]).toEqual([0, []]);
    open();
    panel.chart = readChart(JSON.stringify({ ...JSON.parse(text), changes: [{ p: "api/src/index.ts", c: "changed" }] }));
    expect([words(), works().w]).toEqual(["Hide what is new", true]);
    press("w");
    open();
    expect(words()).toBe("Show what is new");
    press("w");
    open();
    expect(words()).toBe("Hide what is new");
  });

  test("has no full size or closing in a tab of its own", () => {
    herdr.props = () => ({ tab: true });
    open();
    expect(works().f).toBeUndefined();
    expect(works().esc).toBe(false);
    panel.focus = "api";
    expect(works().esc).toBe(true);
  });

  test("without a chart holds only the keys of that screen", () => {
    states["no chart"]();
    open();
    expect(rows().map((row) => row.words)).toEqual(["Draw the chart", "Home", "Pick a project", "Full size", "Close"]);
    Object.assign(panel, { isDrawing: true });
    expect(rows().map((row) => row.words)).toEqual(["Stop the drawing", "Home", "Pick a project", "Full size", "Close"]);
  });

  test("dims b and ⇧B while there is nowhere to go, each on its own", () => {
    const step = { focus: "api", selected: null };
    const now = () => [works().b, works()["⇧B"]];
    open();
    expect(now()).toEqual([false, false]);
    panel.steps = { back: [step], ahead: [] };
    expect(now()).toEqual([true, false]);
    panel.steps = { back: [], ahead: [step] };
    expect(now()).toEqual([false, true]);
  });

  test("fits the panel: two columns with room for them, else one", () => {
    open();
    const sides = () => allIn(list()).filter((one) => called(one, "flex_1").length && one.kind === "v_flex").length;
    expect([called(list(), "w")[0][0], sides()]).toEqual([500, 2]);
    panel.size = { width: 460, height: 600 };
    expect([called(list(), "w")[0][0], sides()]).toEqual([436, 2]);
    panel.size = { width: 300, height: 500 };
    expect([called(list(), "w")[0][0], sides()]).toEqual([276, 0]);
    expect(called(list(), "max_h")[0][0]).toBeLessThan(500);
  });
});

describe("back and forward", () => {
  const step = { focus: "api", selected: null };
  const buttons = () => withId(over(), "steps");
  const isLive = (id) => called(withId(over(), id), "on_click").length > 0;

  beforeEach(() => {
    panel.travel = (by) => void did.push(["travel", by]);
  });

  test("go with b and ⇧B, but not while you type, or over the list of projects", () => {
    press("b");
    press("b", { modifiers: { shift: true } });
    const went = () => did.filter((one) => one[0] === "travel");
    expect(went()).toEqual([["travel", -1], ["travel", 1]]);
    for (const mode of ["isTyping", "isSearching", "isPicking"]) {
      panel[mode] = true;
      press("b");
      panel[mode] = false;
    }
    press("b", { modifiers: { alt: true } });
    expect(went().length).toBe(2);
  });

  test("have buttons beside the ? once there is a step, on a chart only", () => {
    expect(buttons()).toBeUndefined();
    panel.steps = { back: [step], ahead: [] };
    expect([isLive("step-back"), isLive("step-forward")]).toEqual([true, false]);
    click(over(), "step-back", cx);
    panel.steps = { back: [], ahead: [step] };
    expect([isLive("step-back"), isLive("step-forward")]).toEqual([false, true]);
    click(over(), "step-forward", cx);
    expect(did).toEqual([["travel", -1], ["travel", 1]]);
    Object.assign(panel, { isDrawing: true, progress: { step: "scan", isUpdate: true } });
    expect(buttons()).toBeUndefined();
    Object.assign(panel, { isDrawing: false, chart: null });
    expect(buttons()).toBeUndefined();
  });

  test("keep a press on their buttons from the chart, also on the one that is dimmed", () => {
    panel.steps = { back: [step], ahead: [] };
    called(buttons(), "on_mouse_down")[0][1]({}, cx);
    expect(did).toEqual(["focus", "stopped"]);
  });
});

test("a note floats over the chart, above the buttons", () => {
  expect(withId(over(), "note")).toBeUndefined();
  panel.statusNote = "Pick a card first";
  expect(wordsIn(withId(over(), "note"))).toEqual(["Pick a card first"]);
  const [floating, corner] = over().kids.map((one) => called(one, "bottom")[0][0]);
  expect(floating).toBeGreaterThanOrEqual(corner + called(button(), "size")[0][0]);
});
