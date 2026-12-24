import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { leastZoom, wholeFit } from "../mods/chartroom/fit.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, click, element, withId } from "./fake-gpui.js";
import "./fake-herdr.js";

const { chartView } = await import("../mods/chartroom/chart.js");
const mixins = await Promise.all(["viewport", "levels", "details-view", "keys"].map((file) => import(`../mods/chartroom/${file}.js`)));

const text = readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8");
const theme = Object.fromEntries(["background", "border", "foreground", "muted", "dim", "hover"].map((name) => [name, `#${name}`]));
const WINDOW = { width: 1000, height: 800 };
const HEADING = 100;
const cx = { notify() {}, spawn() {}, timer: { after() {} } };

class Panel {}
for (const mixin of mixins.flatMap((one) => Object.values(one)).filter((one) => typeof one === "function" && one.prototype)) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

const hadWindow = globalThis.window;
let panel;
beforeAll(() => {
  globalThis.window = { paint_path: (path) => element("path", path) };
});
afterAll(() => {
  if (hadWindow === undefined) delete globalThis.window;
  else globalThis.window = hadWindow;
});

function draw() {
  const { laid } = panel.view(null);
  if (panel.isWide()) panel.headingHeight = HEADING * laid.zoom;
  return laid;
}

function opened({ width, height, size = WINDOW, view = null }) {
  panel = Object.assign(new Panel(), {
    chart: readChart(text), focus: null, size, viewSize: view, detailsFolded: true, layouts: new Map(), plain: new Map(), plainLaying: new Set(), chartVersion: 1,
    zoom: null, pan: { x: 0, y: 0 }, moveCount: 0, wheelCount: 0, levelCount: 0, dive: null, canSavePicture: () => true, isChartHidden: () => false, liveImpact: () => null, fitQuestion() {},
  });
  const ids = levelOf(panel.chart, null).inside.map((card) => card.id);
  const cards = Object.fromEntries(ids.map((id, index) => [id, [index ? width - 300 : 20, index ? height - 150 : 40]]));
  panel.layouts.set(panel.levelKey(null, panel.direction()), { width, height, cards, lines: {} });
  return draw();
}

const press = () => (panel.fitLevel(cx), draw());
const wheel = (by, at = { x: 500, y: 400 }) => (panel.wheelZoom(panel.zoomNow() * by, at, cx), draw());
const seen = () => ({ zoom: panel.zoomNow(), x: panel.pan.x, y: panel.pan.y });
const tip = () => called(withId(panel.zoomControls(theme, panel.view(null)), "zoom-fit"), "tooltip")[0][0];

function expectWhole(laid, view) {
  const heading = panel.isWide() ? panel.headingNow() : 0;
  const shown = laid.cards.map((card) => ({ left: card.x - panel.pan.x, right: card.x + card.w - panel.pan.x, top: heading + card.y - panel.pan.y, bottom: heading + card.y + card.h - panel.pan.y }));
  expect(shown.length).toBeGreaterThan(1);
  for (const card of shown) {
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.top).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(view.width);
    expect(card.bottom).toBeLessThanOrEqual(view.height);
  }
}

describe("wholeFit", () => {
  test("takes what the tightest side allows, at most 100% and at least 25%", () => {
    expect(wholeFit({ width: 2000, height: 1000 }, WINDOW).zoom).toBe(0.5);
    expect(wholeFit({ width: 1000, height: 2000 }, WINDOW).zoom).toBe(0.4);
    expect(wholeFit({ width: 100, height: 100 }, WINDOW).zoom).toBe(1);
    expect(wholeFit({ width: 1000, height: 9000 }, WINDOW).zoom).toBe(0.25);
  });

  test("puts a level lower than the view in its middle, and a higher one at its top", () => {
    expect(wholeFit({ width: 2000, height: 1000 }, WINDOW).pan).toEqual({ x: 0, y: -150 });
    expect(wholeFit({ width: 1000, height: 9000 }, WINDOW).pan).toEqual({ x: 0, y: 0 });
  });

  test("lets the zoom go below 60% only for a level that needs it", () => {
    expect(leastZoom({ width: 1000, height: 2000 }, WINDOW)).toBe(0.4);
    expect(leastZoom({ width: 1000, height: 1000 }, WINDOW)).toBe(0.6);
    expect(leastZoom(null, WINDOW)).toBe(0.6);
  });
});

describe("0 and the percentage", () => {
  test("show the whole of a tall level, and then its width again", () => {
    const laid = opened({ width: 1200, height: 1900 });
    const first = seen();
    expect(laid.height).toBeGreaterThan(WINDOW.height);
    expect(tip()).toBe("Fit the whole level (0)");
    const zero = () => panel.onKey({ key: "0", modifiers: {} }, { ...cx, stop_propagation() {} });
    const percentage = () => click(panel.zoomControls(theme, panel.view(null)), "zoom-fit", cx);
    for (const next of [zero, percentage]) {
      next();
      expectWhole(draw(), WINDOW);
      expect(panel.zoomNow()).toBe(0.4);
      expect(tip()).toBe("Fit the width (0)");
      next();
      draw();
      expect(seen()).toEqual(first);
      expect(panel.zoom).toBeNull();
    }
  });

  test("show the whole of a wide level in the middle of the view", () => {
    opened({ width: 2500, height: 900 });
    expectWhole(press(), WINDOW);
    const above = -panel.pan.y;
    expect(above).toBeCloseTo(WINDOW.height - above - (HEADING + 900) * panel.zoomNow(), 6);
  });

  test("go back to the width first after zooming or dragging", () => {
    for (const move of [() => wheel(1.1), () => panel.panTo(0, 50), () => panel.panTo(30, 0)]) {
      opened({ width: 1200, height: 1900 });
      move();
      expect(tip()).toBe("Fit the width (0)");
      press();
      expect([panel.zoom, panel.pan]).toEqual([null, { x: 0, y: 0 }]);
      press();
      expect(panel.zoomNow()).toBe(0.4);
    }
  });

  test("leave a level that is whole already as it is", () => {
    for (const size of [{ width: 900, height: 600 }, { width: 1200, height: 860 }, { width: 1000, height: 703 }]) {
      opened(size);
      const first = seen();
      expect(tip()).toBe("Fit the width (0)");
      press();
      expect(seen()).toEqual(first);
      expect(panel.zoom).toBeNull();
    }
  });

  test("use the chart's own part of a side panel, which has no heading", () => {
    const view = { width: 460, height: 300 };
    opened({ width: 900, height: 700, size: { width: 460, height: 640 }, view });
    panel.headingHeight = HEADING;
    expectWhole(press(), view);
    expect(panel.zoomNow()).toBeCloseTo(300 / 700, 6);
  });

  test("stop at 25% on a level too big for that, at its start", () => {
    opened({ width: 1200, height: 5000 });
    press();
    expect(seen()).toEqual({ zoom: 0.25, x: 0, y: 0 });
  });

  test("do nothing to a level laid out plainly but bring it back", () => {
    opened({ width: 1200, height: 1900 });
    panel.memo.laid = { cards: [], curves: [], width: 1000, height: 4000 };
    expect(panel.wholeNext()).toBeNull();
    panel.pan = { x: 0, y: 60 };
    panel.fitLevel(cx);
    expect([panel.zoom, panel.pan]).toEqual([null, { x: 0, y: 0 }]);
    panel.zoomTo(0.1, cx);
    expect(panel.zoom).toBe(0.6);
  });
});

test("the lines of the card under the pointer are as thin as the others", () => {
  const line = { key: "a", from: "n:a", to: "n:b", points: [[0, 0], [100, 100]] };
  const widths = (zoom) => allIn(chartView({ t: theme, laid: { cards: [], bands: [], lines: [line], left: 0, width: 200, height: 200, zoom }, hovered: "n:a", levelKey: "1" }))
    .filter((one) => one.kind === "path" && /^(hot|lines)-/.test(called(one, "id")[0][0])).map((one) => one.made[0].width);
  expect(widths(1)).toEqual([1.2, 1.2]);
  expect(widths(0.3)).toEqual([0.6, 0.6]);
});

describe("zooming by hand", () => {
  const steps = (by, count) => Array.from({ length: count }, () => (wheel(by), panel.zoomNow()));

  test("goes on from the whole level without a jump, and not out any further", () => {
    opened({ width: 1200, height: 1900 });
    press();
    const [first] = steps(1.05, 1);
    expect(first).toBeCloseTo(0.42, 10);
    expect(steps(0.9, 3).at(-1)).toBeCloseTo(0.4, 10);
    panel.zoomTo(panel.zoomNow() * 1.2, cx);
    draw();
    expect(panel.zoomNow()).toBeCloseTo(0.48, 10);
    panel.zoomTo(panel.zoomNow() / 1.2 / 1.2, cx);
    draw();
    expect(panel.zoomNow()).toBeCloseTo(0.4, 10);
  });

  test("ends where the whole level is in view, else at 60%, and at 160%", () => {
    opened({ width: 1200, height: 1900 });
    expect(steps(0.8, 8).at(-1)).toBeCloseTo(0.4, 10);
    opened({ width: 900, height: 600 });
    expect(steps(0.8, 8).at(-1)).toBe(0.6);
    expect(steps(1.3, 8).at(-1)).toBe(1.6);
  });

  test("does not jump in when the view has grown since", () => {
    opened({ width: 1200, height: 1900 });
    press();
    panel.size = { width: 1400, height: 1400 };
    draw();
    wheel(0.99);
    expect(panel.zoomNow()).toBeCloseTo(0.4, 10);
    wheel(1.05);
    expect(panel.zoomNow()).toBeCloseTo(0.42, 10);
  });

  test("keeps what is under the pointer there, also while the level is narrower than the view", () => {
    opened({ width: 1200, height: 1900 });
    const card = press().cards.at(-1);
    const at = (one) => ({ x: one.x - panel.pan.x, y: panel.headingNow() + one.y - panel.pan.y });
    const pointer = at(card);
    for (let i = 0; i < 25; i += 1) {
      const now = at(wheel(1.06, pointer).cards.at(-1));
      expect(now.x).toBeCloseTo(pointer.x, 6);
      expect(now.y).toBeCloseTo(pointer.y, 6);
    }
    expect(panel.zoomNow()).toBe(1.6);
    expect(panel.memo.laid.left).toBe(0);
  });
});
