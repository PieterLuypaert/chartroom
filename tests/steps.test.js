import { afterAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import "./fake-gpui.js";
import "./fake-herdr.js";

const { Levels } = await import("../mods/chartroom/levels.js");
const { Viewport } = await import("../mods/chartroom/viewport.js");
const { Dive } = await import("../mods/chartroom/dive.js");
const { Finding } = await import("../mods/chartroom/finding.js");
const { Impact } = await import("../mods/chartroom/impact.js");
const { NO_STEPS, stepBeside, stepsAfter, stepsOn } = await import("../mods/chartroom/steps-model.js");

const graph = JSON.parse(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const VIEW = { width: 1000, height: 700 };
const TIDES = "f:api/src/routes/tides.ts";
const PORT = "f:site/src/pages/port.tsx";
const AT_REST = { zoom: null, pan: { x: 0, y: 0 } };

class Panel {}
for (const mixin of [Viewport, Levels, Dive, Finding, Impact]) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

let panel;
let timers;
let clock;
const cx = { notify() {}, spawn: (work) => void work(cx), timer: { after: (ms, work) => timers.push({ at: clock + ms, work }) } };

function pass(ms) {
  const end = clock + ms;
  const at = (time) => {
    clock = time;
    setSystemTime(new Date(1e12 + clock));
  };
  for (;;) {
    const next = timers.filter((one) => one.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) return at(end);
    timers = timers.filter((one) => one !== next);
    at(next.at);
    next.work(cx);
    panel.followDive();
  }
}

function elkOf(level) {
  const cards = Object.fromEntries([...level.inside, ...level.outside].map((card, index) => [card.id, [20 + 260 * (index % 3), 40 + 100 * Math.floor(index / 3)]]));
  return { width: 1000, height: 500, cards, lines: {} };
}

function layOutAll() {
  for (const focus of [null, "site", "site.pages", "api", "api.routes"]) panel.layouts.set(panel.levelKey(focus, "RIGHT"), elkOf(levelOf(panel.chart, focus)));
  panel.view(null);
}

const place = () => [panel.focus, panel.selected];
const look = () => ({ zoom: panel.zoom, pan: panel.pan });
const cardOn = (id) => panel.cardOf(panel.view(null), id);
const pick = (id) => panel.pick(cardOn(id), false, cx);
const search = (focus, ref) => panel.jumpTo({ focus, ref }, cx);
const back = () => panel.travel(-1, cx);
const forward = () => panel.travel(1, cx);
const open = (id) => {
  panel.open(cardOn(id), cx);
  pass(1000);
};
const up = () => {
  panel.up(cx);
  pass(1000);
};

beforeEach(() => {
  [timers, clock] = [[], 0];
  setSystemTime(new Date(1e12));
  panel = Object.assign(new Panel(), {
    chart: readChart(JSON.stringify(graph)), chartVersion: 1, focus: null, selected: null, steps: NO_STEPS, size: VIEW, viewSize: VIEW, hasSize: true, detailsFolded: false, detailsShown: () => 0, headingHeight: 120,
    layouts: new Map(), laying: new Set(), plain: new Map(), plainLaying: new Set(), levelCount: 0, litCount: 0, moveCount: 0, wheelCount: 0, levelAsked: 0, aheadCount: 0,
    ...AT_REST, isEntering: false, dive: null, liveImpact: () => null, explainSoon() {}, handle: { focus() {} },
  });
  layOutAll();
});
afterAll(() => setSystemTime());

describe("going back", () => {
  test("after a search result shows the first level with its card picked, and forward undoes it", () => {
    pick("n:api");
    search("site.pages", PORT);
    back();
    expect(place()).toEqual([null, "n:api"]);
    forward();
    expect(place()).toEqual(["site.pages", PORT]);
    expect([panel.canTravel(-1), panel.canTravel(1)]).toEqual([true, false]);
    panel.unpick(cx);
    expect(panel.canTravel(1)).toBe(false);
  });

  test("goes over going inside and up, one at a time", () => {
    open("n:api");
    open("n:api.routes");
    up();
    expect(place()).toEqual(["api", "n:api.routes"]);
    const seen = ["api.routes", "api", null].map(() => {
      back();
      return panel.focus;
    });
    expect(seen).toEqual(["api.routes", "api", null]);
    expect(panel.canTravel(-1)).toBe(false);
  });

  test("goes to the card picked last on a level, not over every card picked there", () => {
    open("n:api");
    const [first, second] = levelOf(panel.chart, "api").inside.map((card) => card.id);
    pick(first);
    pick(second);
    search("site.pages", PORT);
    back();
    expect(place()).toEqual(["api", second]);
    back();
    expect(place()).toEqual([null, "n:api"]);
  });

  test("shows the card you went into picked, also when a double-click on it put it down first", () => {
    pick("n:api");
    pick("n:api");
    expect(panel.selected).toBeNull();
    panel.pick(cardOn("n:api"), true, cx);
    pass(1000);
    expect(place()).toEqual(["api", null]);
    back();
    expect(place()).toEqual([null, "n:api"]);
  });

  test("skips a step to the card you are on, picked by hand meanwhile", () => {
    open("n:site");
    up();
    pick("n:api");
    search(null, "n:site");
    pick("n:api");
    back();
    expect(panel.focus).toBe("site");
    forward();
    expect(place()).toEqual([null, "n:api"]);
    expect(panel.canTravel(1)).toBe(false);
    back();
    pick("n:site.pages");
    back();
    expect(place()).toEqual([null, "n:site"]);
  });

  test("leaves no second step ahead to a card you went back from and picked by hand", () => {
    search("api.routes", TIDES);
    search(null, "n:api");
    search(null, "n:site");
    back();
    pick("n:site");
    back();
    expect(place()).toEqual(["api.routes", TIDES]);
    forward();
    expect(place()).toEqual([null, "n:site"]);
    pick("n:jobs");
    expect(panel.canTravel(1)).toBe(false);
  });

  test("has nowhere to go when the only step is the card you are on", () => {
    pick("n:api");
    search(null, "n:site");
    expect(panel.canTravel(-1)).toBe(true);
    pick("n:api");
    expect(panel.canTravel(-1)).toBe(false);
  });

  test("counts a search result on the level you are on, but not the card you are on", () => {
    pick("n:api");
    search(null, "n:site");
    search(null, "n:site");
    back();
    expect(place()).toEqual([null, "n:api"]);
    expect(panel.canTravel(-1)).toBe(false);
  });

  test("on the way into a card returns to what was on screen, and is no step", () => {
    search("api", null);
    Object.assign(panel, { zoom: 1.2, pan: { x: 30, y: 10 } });
    panel.open(cardOn("n:api.routes"), cx);
    pass(100);
    back();
    pass(1000);
    expect([place(), look()]).toEqual([["api", null], { zoom: 1.2, pan: { x: 30, y: 10 } }]);
    expect(panel.canTravel(1)).toBe(false);
    back();
    expect(panel.focus).toBeNull();
  });

  test("has nowhere to go at first, and stays where it is then", () => {
    pick("n:api");
    back();
    forward();
    expect(place()).toEqual([null, "n:api"]);
  });
});

test("a new jump clears what was ahead", () => {
  search("site.pages", PORT);
  back();
  expect(panel.canTravel(1)).toBe(true);
  search("api.routes", TIDES);
  expect(panel.canTravel(1)).toBe(false);
  back();
  expect(place()).toEqual([null, null]);
});

test("a search result that is the card you are on leaves what was ahead", () => {
  pick("n:api");
  search("site.pages", PORT);
  back();
  search(null, "n:api");
  forward();
  expect(place()).toEqual(["site.pages", PORT]);
});

test("a card picked while the level before is still worked out is where forward leads, and back goes on from there", async () => {
  const step = (focus, selected = null) => ({ focus, selected });
  panel.chart = readChart(JSON.stringify(graph));
  Object.assign(panel, { selected: "n:api", steps: { back: [step("site"), step(null, "n:api")], ahead: [] } });
  back();
  pick("n:jobs");
  for (let turn = 0; turn < 50; turn += 1) {
    pass(10);
    await Promise.resolve();
  }
  expect(place()).toEqual(["site", null]);
  panel.selected = "n:site.pages";
  expect(panel.canTravel(-1)).toBe(false);
  forward();
  expect(place()).toEqual([null, "n:jobs"]);
});

test("a jump overtaken by another one is no step", async () => {
  panel.chart = readChart(JSON.stringify(graph));
  panel.memo.chart = panel.chart;
  search("site.pages", PORT);
  search("api.routes", TIDES);
  for (let turn = 0; turn < 50; turn += 1) {
    pass(10);
    await Promise.resolve();
  }
  expect(place()).toEqual(["api.routes", TIDES]);
  expect(panel.steps.back.map((one) => one.focus)).toEqual([null]);
});

describe("the zoom and the place on the level", () => {
  const LOOK = { zoom: 1.3, pan: { x: 210, y: 140 } };

  test("come back as they were, both ways", () => {
    Object.assign(panel, LOOK);
    search("site.pages", PORT);
    expect(look()).toEqual(AT_REST);
    const there = { zoom: 0.8, pan: { x: -40, y: 25 } };
    Object.assign(panel, there);
    back();
    expect(look()).toEqual(LOOK);
    forward();
    expect(look()).toEqual(there);
  });

  test("are those from before the zoom into a card", () => {
    Object.assign(panel, LOOK);
    open("n:api");
    back();
    expect(look()).toEqual(LOOK);
  });

  test("are those of the level at rest when you go into a card while it still backs away", () => {
    open("n:api");
    panel.up(cx);
    pass(100);
    open("n:api");
    expect(panel.focus).toBe("api");
    back();
    expect([place(), look()]).toEqual([[null, "n:api"], AT_REST]);
  });

  test("keep the level in sight when the chart is another size by then", () => {
    Object.assign(panel, { zoom: 1.6, pan: { x: 0, y: -500 } });
    search("site.pages", PORT);
    panel.viewSize = { width: 1000, height: 300 };
    back();
    expect(look()).toEqual({ zoom: 1.6, pan: { x: 0, y: -180 } });
  });

  for (const [name, measured] of Object.entries({ "": 1040, ", also before the chart is measured again": 1400 })) {
    test(`keep the same cards on top when the details unfold and the level takes a smaller zoom to fit the width${name}`, () => {
      const key = panel.levelKey(null, "RIGHT");
      panel.layouts.set(key, { ...panel.layouts.get(key), width: 1400, height: 2400 });
      Object.assign(panel, { size: { width: 1400, height: 700 }, viewSize: { width: 1400, height: 700 }, detailsFolded: true, detailsShown: () => 360 });
      panel.foldDetails = (isFolded) => void (panel.detailsFolded = isFolded);
      panel.view(null);
      expect(panel.zoomNow()).toBe(1);
      panel.pan = { x: 40, y: 900 };
      search("site.pages", PORT);
      panel.viewSize = { width: measured, height: 700 };
      back();
      panel.view(null);
      expect([panel.zoomNow(), look()]).toEqual([0.75, { zoom: null, pan: { x: 30, y: 675 } }]);
    });
  }

  test("start over when the level is laid out anew", () => {
    Object.assign(panel, LOOK);
    search("site.pages", PORT);
    panel.chartVersion = 2;
    layOutAll();
    back();
    expect([place(), look()]).toEqual([[null, null], AT_REST]);
  });
});

describe("the steps after an update", () => {
  const without = ({ nodes = [], files = [] }) => readChart(JSON.stringify({ ...graph, nodes: graph.nodes.filter((one) => !nodes.includes(one.id)), files: graph.files.filter((one) => !files.includes(one.p)) }));
  const step = (focus, selected = null) => ({ focus, selected });
  const here = step("api");

  test("leave out a part or a card that is gone, and a file that is in another part now", () => {
    const steps = { back: [step(null), step("site.pages", PORT), step(null, "n:site")], ahead: [step("api.routes", TIDES), step("site.pages")] };
    expect(stepsOn(without({}), steps)).toEqual(steps);
    expect(stepsOn(without({ files: [PORT.slice(2)] }), steps)).toEqual({ back: [step(null), step(null, "n:site")], ahead: steps.ahead });
    expect(stepsOn(without({ nodes: ["site.pages"], files: [PORT.slice(2)] }), steps)).toEqual({ back: [step(null), step(null, "n:site")], ahead: [step("api.routes", TIDES)] });
    const moved = readChart(JSON.stringify({ ...graph, files: graph.files.map((one) => (one.p === TIDES.slice(2) ? { ...one, n: "api" } : one)) }));
    expect(stepsOn(moved, steps).ahead).toEqual([step("site.pages")]);
  });

  test("open a level with nothing picked when the card stood around it and no link leads there now", () => {
    search("site", "n:api");
    expect(cardOn("n:api").isInside).toBe(false);
    search("api.routes", TIDES);
    panel.chart = readChart(JSON.stringify({ ...graph, links: [] }));
    panel.steps = stepsOn(panel.chart, panel.steps);
    panel.chartVersion = 2;
    layOutAll();
    back();
    expect(place()).toEqual(["site", null]);
  });

  test("never lead to the place you are on, once what was between is gone or the card around it went", () => {
    const beside = (chart, steps) => [-1, 1].map((by) => stepBeside(stepsOn(chart, steps), by, here));
    const over = { back: [step(null), here, step("site.pages", PORT)], ahead: [step("site.pages", PORT)] };
    expect(beside(without({}), over)).toEqual([step("site.pages", PORT), step("site.pages", PORT)]);
    expect(beside(without({ files: [PORT.slice(2)] }), over)).toEqual([step(null), null]);
    const around = { back: [step(null), step("api", "n:site")], ahead: [step("api", "n:site")] };
    expect(beside(without({}), around)).toEqual([step("api", "n:site"), step("api", "n:site")]);
    expect(beside(readChart(JSON.stringify({ ...graph, links: [] })), around)).toEqual([step(null), null]);
  });
});

test("only the latest fifty steps are kept", () => {
  let steps = NO_STEPS;
  for (let at = 0; at < 60; at += 1) steps = stepsAfter(steps, { focus: `p${at}`, selected: null }, { focus: `p${at + 1}`, selected: null });
  expect([steps.back.length, steps.back[0].focus, steps.back.at(-1).focus]).toEqual([50, "p10", "p59"]);
});
