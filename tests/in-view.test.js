import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { panToShow } from "../mods/chartroom/fit.js";
import "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { default: Chartroom } = await import("../mods/chartroom/main.js");
const mixins = await Promise.all(["viewport", "levels", "dive", "finding", "details-view", "impact", "changes"].map((file) => import(`../mods/chartroom/${file}.js`)));
const { NO_STEPS } = await import("../mods/chartroom/steps-model.js");

class Panel {}
for (const mixin of mixins.flatMap((one) => Object.values(one)).filter((one) => typeof one === "function" && one.prototype)) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

for (const name of ["moveTo", "remember", "viewNow"]) Panel.prototype[name] = Chartroom.prototype[name];

const FILES = 24;
const HEADING = 120;
const chart = readChart(JSON.stringify({
  schema: "chartroom/chart@1",
  nodes: [{ id: "api", parent: null, label: "Server" }, { id: "web", parent: null, label: "Website" }],
  files: [...Array.from({ length: FILES }, (_, at) => ({ p: `api/file${String(at).padStart(2, "0")}.ts`, n: "api", name: `File ${at}`, d: "" })), { p: "web/page.ts", n: "web", name: "Page", d: "" }],
  links: [],
}));
const LAST = `f:api/file${FILES - 1}.ts`;

const { localStorage: hadStorage } = globalThis;
beforeAll(() => {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
});
afterAll(() => {
  if (hadStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = hadStorage;
});

let panel;
let timers;
const cx = { notify() {}, stop_propagation() {}, spawn() {}, timer: { after: (_ms, work) => timers.push(work) } };

const gridOf = (level, columns, height) => {
  const cards = Object.fromEntries([...level.inside, ...level.outside].map((card, at) => [card.id, [20 + 260 * (at % columns), 40 + 100 * Math.floor(at / columns)]]));
  return { width: 40 + 260 * columns, height, cards, lines: {} };
};
const layOutAll = (kinds = { RIGHT: [3, 900], DOWN: [1, 2500] }) => {
  for (const focus of [null, "api", "web"]) for (const [direction, [columns, height]] of Object.entries(kinds)) panel.layouts.set(panel.levelKey(focus, direction), gridOf(levelOf(chart, focus), columns, focus === "api" ? height : 300));
};
const draw = () => {
  const { laid } = panel.view(null);
  if (laid && panel.isWide()) panel.headingSized({ width: 600, height: HEADING * panel.zoomNow() }, cx);
  return laid;
};
const top = () => (panel.isWide() ? panel.headingNow() : 0);
const boxOf = (card) => ({ left: card.x - panel.pan.x, right: card.x + card.w - panel.pan.x, top: top() + card.y - panel.pan.y, bottom: top() + card.y + card.h - panel.pan.y });
const isWhole = (id) => {
  const box = boxOf(draw().cards.find((card) => card.id === id));
  const { width, height } = panel.visible();
  return box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height;
};
const inView = () => {
  const { width, height } = panel.visible();
  return draw().cards.map(boxOf).filter((box) => box.right > 0 && box.bottom > 0 && box.left < width && box.top < height).length;
};
const opened = (size, more = {}) => {
  timers = [];
  panel = Object.assign(new Panel(), {
    chart, chartVersion: 1, focus: "api", selected: null, steps: NO_STEPS, size, viewSize: size, hasSize: true, detailsFolded: true, detailsDragged: { width: null, height: null }, headingHeight: null, shownCard: null,
    layouts: new Map(), laying: new Set(), plain: new Map(), plainLaying: new Set(), levelCount: 0, litCount: 0, moveCount: 0, foldCount: 0, clicked: null, wheelCount: 0, levelAsked: 0, aheadCount: 0,
    zoom: null, pan: { x: 0, y: 0 }, dive: null, drag: null, didDrag: false, isCardClick: false, explainSoon() {}, fitQuestion() {}, handle: { focus() {} }, liveImpact: () => null, ...more,
  });
  layOutAll();
  draw();
};
const cardOn = (id) => panel.cardOf(panel.view(null), id);
const pass = () => timers.splice(0).forEach((work) => work(cx));
const NARROW = { width: 460, height: 840 };
const WIDE = { width: 1100, height: 700 };

describe("some of the chart stays in view", () => {
  test("zooming out at the end of a tall level, with the same cards on top", () => {
    opened(NARROW);
    panel.panTo(0, 1500);
    const before = inView();
    const topCard = () => draw().cards.findIndex((card) => boxOf(card).bottom > 0);
    const first = topCard();
    for (let press = 0; press < 3; press += 1) {
      panel.zoomTo(panel.zoomNow() / 1.2, cx);
      expect(inView()).toBeGreaterThanOrEqual(before);
      expect(topCard()).toBe(first);
    }
  });

  test("zooming in from the start of a level, which stays its start", () => {
    opened(WIDE);
    panel.zoomTo(1.2, cx);
    expect(panel.pan).toEqual({ x: 0, y: 0 });
  });

  test("folding the details away and back on a level that turns its direction", () => {
    opened(WIDE);
    layOutAll({ RIGHT: [12, 400], DOWN: [1, 2500] });
    expect(panel.direction()).toBe("RIGHT");
    panel.panTo(1300, 0);
    expect(inView()).toBeGreaterThan(0);
    panel.foldDetails(false, cx);
    expect(panel.direction()).toBe("DOWN");
    expect(inView()).toBeGreaterThan(0);
    panel.panTo(0, 1900);
    panel.foldDetails(true, cx);
    expect(panel.direction()).toBe("RIGHT");
    expect(inView()).toBeGreaterThan(0);
  });

  test("picking a card that unfolds the details, that card first of all", () => {
    opened(WIDE);
    layOutAll({ RIGHT: [12, 400], DOWN: [1, 2500] });
    panel.panTo(1300, 0);
    const card = draw().cards.findLast((one) => boxOf(one).left > 0 && boxOf(one).right < WIDE.width);
    panel.pickOnChart(cardOn(card.id), false, cx);
    pass();
    expect([panel.detailsFolded, panel.direction(), isWhole(card.id)]).toEqual([false, "DOWN", true]);
  });

  test("making the panel or the details another size", () => {
    opened(WIDE, { detailsFolded: false });
    panel.panTo(0, 1900);
    panel.resized({ width: 1700, height: 700 }, cx);
    expect(panel.direction()).toBe("RIGHT");
    expect(inView()).toBeGreaterThan(0);
    panel.panTo(-1400, 0);
    panel.resized({ width: 500, height: 700 }, cx);
    panel.viewSized({ width: 500, height: 400 }, cx);
    expect(inView()).toBeGreaterThan(0);
  });
});

describe("the wheel", () => {
  const under = (pointer) => ({ x: (panel.pan.x + pointer.x - (panel.memo.laid.left ?? 0)) / panel.zoomNow(), y: (panel.pan.y + pointer.y) / panel.zoomNow() });

  test("keeps what is under the pointer there at the bottom and right end of a level", () => {
    opened(WIDE);
    layOutAll({ RIGHT: [5, 4398], DOWN: [1, 2500] });
    panel.zoomTo(0.9, cx);
    draw();
    panel.panTo(1e5, 1e5);
    const pointer = { x: 100, y: 90 };
    const before = under(pointer);
    panel.wheelZoom(panel.zoomNow() * 1.35, pointer, cx);
    draw();
    expect(under(pointer).x).toBeCloseTo(before.x, 6);
    expect(under(pointer).y).toBeCloseTo(before.y, 6);
  });

  test("ends at the same zoom and point however many turns come before a draw", () => {
    const pointer = { x: 700, y: 500 };
    const after = (isDrawn) => {
      opened(WIDE);
      layOutAll({ RIGHT: [5, 4398], DOWN: [1, 2500] });
      draw();
      panel.panTo(100, 1000);
      const [before, start] = [under(pointer), panel.zoomNow()];
      for (let turn = 0; turn < 4; turn += 1) {
        panel.wheelZoom(panel.zoomNow() * 1.08, pointer, cx);
        if (isDrawn) draw();
      }
      draw();
      expect(under(pointer).y).toBeCloseTo(before.y, 6);
      return [panel.zoomNow() / start, panel.pan];
    };
    const [zoom, pan] = after(true);
    const [zoomAtOnce, panAtOnce] = after(false);
    expect(zoom).toBeCloseTo(1.08 ** 4, 10);
    expect(zoomAtOnce).toBeCloseTo(zoom, 10);
    for (const side of ["x", "y"]) expect(panAtOnce[side]).toBeCloseTo(pan[side], 6);
  });
});

describe("the picked card comes in view", () => {
  test("found with Find at the end of a tall level, beside the chart and under it", () => {
    for (const size of [NARROW, WIDE]) {
      opened(size, { focus: null, detailsFolded: false });
      panel.jumpTo({ focus: "api", ref: LAST }, cx);
      expect([panel.focus, panel.selected, isWhole(LAST)]).toEqual(["api", LAST, true]);
    }
  });

  test("found on a level that is still to be laid out, once it is", async () => {
    opened(NARROW, { focus: null, detailsFolded: false });
    const layouts = [...panel.layouts];
    panel.layouts = new Map(layouts.filter(([key]) => !key.includes(":api:")));
    panel.laidByElk = async ([one]) => ({ [one.key]: Object.fromEntries(layouts)[one.key] });
    panel.layAhead = () => {};
    panel.jumpTo({ focus: "api", ref: LAST }, cx);
    const works = [];
    panel.view({ ...cx, spawn: (work) => works.push(work(cx)) });
    await Promise.all(works);
    expect(isWhole(LAST)).toBe(true);
  });

  test("laid out plainly, but not once its project is left", async () => {
    for (const isLeft of [false, true]) {
      opened({ width: 460, height: 300 }, { selected: LAST });
      panel.layouts.set(panel.levelKey("api", "DOWN"), { error: "too big" });
      const works = [];
      panel.view({ ...cx, spawn: (work) => works.push(work(cx)) });
      if (isLeft) panel.chart = null;
      await Promise.all(works);
      expect([works.length, panel.plain.size, panel.pan.y > 0]).toEqual([1, 1, !isLeft]);
    }
  });

  test("still, when the chart turns out lower or its heading taller once drawn, but not after it was moved by hand", () => {
    opened(NARROW, { focus: null, detailsFolded: true });
    panel.jumpTo({ focus: "api", ref: LAST }, cx);
    panel.viewSized({ width: 460, height: 420 }, cx);
    expect(isWhole(LAST)).toBe(true);
    panel.pressed({ position: { x: 0, y: 0 } });
    panel.dragged({ position: { x: 0, y: 900 } }, cx);
    panel.released(cx);
    const { pan } = panel;
    panel.viewSized({ width: 460, height: 400 }, cx);
    expect(panel.pan).toEqual(pan);
  });

  test("by pressing ↓ and ↑ past the edge of the view, and leaves the chart still when it is in view", () => {
    opened(NARROW);
    const cards = draw().cards.map((card) => card.id);
    let moves = 0;
    for (const [by, order] of [[1, cards], [-1, cards.slice(0, -1).reverse()]]) for (const id of order) {
      const { pan } = panel;
      const wasWhole = isWhole(id);
      panel.step(panel.view(null), by);
      expect([panel.selected, isWhole(id)]).toEqual([id, true]);
      if (wasWhole) expect(panel.pan).toEqual(pan);
      else moves += 1;
    }
    expect(moves).toBeGreaterThan(4);
  });

  test("picked by a row in the details, but a click on the chart moves nothing", () => {
    opened(NARROW, { detailsFolded: false });
    panel.pick(cardOn(LAST), false, cx);
    expect(isWhole(LAST)).toBe(true);
    const half = draw().cards[5];
    panel.panTo(0, half.y + half.h / 2);
    const { pan } = panel;
    panel.pickOnChart(cardOn(half.id), false, cx);
    expect([panel.selected, panel.pan]).toEqual([half.id, pan]);
  });

  test("by no more than it takes", () => {
    expect([panToShow(0, 100, 80, 800), panToShow(200, 100, 80, 800), panToShow(0, 1000, 80, 800), panToShow(300, 10, 80, 800), panToShow(0, 900, 790, 800)]).toEqual([0, 52, 328, 0, 852]);
  });
});

describe("the click that ends a drag", () => {
  const drag = () => {
    panel.pressed({ position: { x: 300, y: 300 } });
    panel.dragged({ position: { x: 300, y: 200 } }, cx);
    panel.released(cx);
  };

  test("picks nothing on a card, and leaves what is picked on the ground", () => {
    opened(NARROW, { detailsFolded: false, selected: LAST });
    drag();
    panel.pickOnChart(cardOn("f:api/file01.ts"), false, cx);
    panel.clickedChart(cx);
    expect(panel.selected).toBe(LAST);
    drag();
    panel.clickedChart(cx);
    expect(panel.selected).toBe(LAST);
  });

  test("is over by the next click on a row in the details", () => {
    opened(NARROW, { detailsFolded: false, selected: LAST });
    drag();
    panel.clickedChart(cx);
    panel.pick(cardOn("f:api/file01.ts"), false, cx);
    expect(panel.selected).toBe("f:api/file01.ts");
  });
});

describe("a double-click with the details folded", () => {
  const cardAt = ({ x, y }) => draw().cards.find((card) => {
    const box = boxOf(card);
    return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  });
  const start = (width) => {
    opened({ width, height: 700 }, { focus: null });
    layOutAll({ RIGHT: [3, 900], DOWN: [1, 2500] });
    const box = boxOf(draw().cards.find((card) => card.id === "n:web"));
    return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  };
  const into = () => (panel.dive?.isInto ? panel.dive.id : null);

  test("goes inside the card under the first click, at any width", () => {
    for (const width of [1000, 1150, 1300, 1600]) {
      const pointer = start(width);
      panel.pickOnChart(cardOn(cardAt(pointer).id), false, cx);
      expect(panel.selected).toBe("n:web");
      panel.pickOnChart(cardOn(cardAt(pointer)?.id) ?? {}, true, cx);
      expect([width, into()]).toEqual([width, "n:web"]);
      pass();
      expect(panel.detailsFolded).toBe(true);
    }
  });

  test("goes there too when the second click comes late, and lands on another card", () => {
    start(1150);
    panel.pickOnChart(cardOn("n:web"), false, cx);
    pass();
    panel.pickOnChart(cardOn("n:api"), true, cx);
    expect(into()).toBe("n:web");
  });

  test("goes there too when the second click comes late, and lands beside the cards", () => {
    start(1150);
    panel.pickOnChart(cardOn("n:web"), false, cx);
    panel.clickedChart({ click_count: 1 }, cx);
    pass();
    panel.pressed({ position: { x: 5, y: 5 } });
    panel.clickedChart({ click_count: 2 }, cx);
    expect(into()).toBe("n:web");
  });

  test("beside the cards puts the card down, when its first click was there too", () => {
    start(1150);
    panel.pickOnChart(cardOn("n:web"), false, cx);
    panel.clickedChart({ click_count: 1 }, cx);
    pass();
    for (const click_count of [1, 2]) {
      panel.pressed({ position: { x: 5, y: 5 } });
      panel.clickedChart({ click_count }, cx);
      expect([panel.selected, into()]).toEqual([null, null]);
    }
  });

  test("is not awaited by a single click for longer than a moment: the card is picked at once, the details unfold", () => {
    start(1300);
    panel.pickOnChart(cardOn("n:web"), false, cx);
    expect([panel.selected, panel.detailsFolded]).toEqual(["n:web", true]);
    pass();
    expect([panel.selected, panel.detailsFolded, isWhole("n:web")]).toEqual(["n:web", false, true]);
  });
});

describe("a level that is laid out plainly", () => {
  const big = readChart(JSON.stringify({ schema: "chartroom/chart@1", nodes: [{ id: "api", parent: null, label: "Server" }], files: Array.from({ length: 400 }, (_, at) => ({ p: `api/file${at}.ts`, n: "api", name: `File ${at}`, d: "" })), links: [] }));
  const start = async (size, more = {}) => {
    opened(size, more);
    panel.chart = big;
    for (const direction of ["RIGHT", "DOWN"]) panel.layouts.set(panel.levelKey("api", direction), { error: "too big" });
    await settle();
  };
  const settle = async () => {
    for (let turn = 0; turn < 3; turn += 1) {
      const works = [];
      panel.view({ ...cx, spawn: (work) => works.push(work(cx)) });
      if (panel.viewSize.width !== panel.chartWidth()) panel.viewSized({ width: panel.chartWidth(), height: 200 }, cx);
      draw();
      await Promise.all(works);
    }
  };

  test("keeps cards in view, about the same ones, when the details fold away or either is made another size", async () => {
    const ways = [
      [{ width: 1200, height: 200 }, false, () => panel.foldDetails(true, cx)],
      [{ width: 460, height: 200 }, true, () => panel.resized({ width: 850, height: 200 }, cx)],
      [{ width: 1500, height: 200 }, false, () => panel.keepDetailsSize("width", 260, cx)],
    ];
    for (const [size, detailsFolded, change] of ways) {
      await start(size, { detailsFolded, detailsDragged: { width: 700, height: null } });
      const { height } = draw();
      panel.panTo(0, 1e6);
      panel.panTo(0, panel.pan.y - 80);
      expect(inView()).toBeGreaterThan(0);
      change();
      await settle();
      expect(draw().height).toBeLessThan(height);
      expect(inView()).toBeGreaterThan(0);
    }
  });

  test("starts in view when it runs the other way, once ELK gives up on that too", async () => {
    await start({ width: 1200, height: 200 }, { detailsFolded: false, detailsDragged: { width: 700, height: null } });
    panel.layouts.delete(panel.levelKey("api", "RIGHT"));
    panel.panTo(0, 1e6);
    panel.foldDetails(true, cx);
    draw();
    panel.layouts.set(panel.levelKey("api", "RIGHT"), { error: "too big" });
    await settle();
    expect(inView()).toBeGreaterThan(0);
  });

  test("keeps the card in view that a click with the details folded picks", async () => {
    await start({ width: 1300, height: 200 });
    panel.panTo(0, 1e6);
    const card = draw().cards.findLast((one) => boxOf(one).top > 0);
    panel.pickOnChart(cardOn(card.id), false, cx);
    pass();
    await settle();
    expect([panel.detailsFolded, isWhole(card.id)]).toEqual([false, true]);
  });
});

describe("a project you come back to", () => {
  const stubs = { context: "harbour", place: {}, keepSeen() {}, closeMenus() {}, noteReads() {}, isSameProject: () => true };
  const other = readChart(JSON.stringify({ schema: "chartroom/chart@1", nodes: [{ id: "p", parent: null, label: "P" }], files: [], links: [] }));
  const away = (change) => {
    panel.moveTo("ferry", {});
    Object.assign(panel, { chart: other, chartVersion: 2, focus: null, selected: null, isLeaving: false });
    change();
    panel.moveTo("harbour", {});
  };

  test("is in view after the details were folded or unfolded on another one", () => {
    for (const [from, detailsFolded] of [[1300, true], [1900, false]]) {
      opened(WIDE, { ...stubs, views: new Map(), detailsFolded });
      layOutAll({ RIGHT: [12, 400], DOWN: [1, 2500] });
      expect(panel.direction()).toBe(detailsFolded ? "RIGHT" : "DOWN");
      panel.panTo(detailsFolded ? from : 0, detailsFolded ? 0 : from);
      expect(inView()).toBeGreaterThan(0);
      away(() => panel.foldDetails(!detailsFolded, cx));
      expect([panel.focus, inView() > 0]).toEqual(["api", true]);
    }
  });

  test("has the same cards on top when it still runs the same way, and stays as it was when nothing changed", () => {
    opened(NARROW, { ...stubs, views: new Map() });
    panel.panTo(0, 1500);
    const topCard = () => draw().cards.findIndex((card) => boxOf(card).bottom > 0);
    const [first, { pan }] = [topCard(), panel];
    away(() => {});
    expect(panel.pan).toEqual(pan);
    away(() => panel.resized({ width: 240, height: 840 }, cx));
    expect([topCard(), panel.zoomNow() < 1]).toEqual([first, true]);
  });
});

describe("with Herdr zoomed in", () => {
  beforeAll(() => {
    herdr.settings = () => ({ zoom: 1.5 });
  });
  afterAll(resetHerdr);

  test("a drag moves the chart as far as the pointer goes, as it does the edge of the details", () => {
    opened(WIDE, { detailsFolded: false });
    panel.panTo(0, 500);
    panel.pressed({ position: { x: 300, y: 300 } });
    panel.dragged({ position: { x: 300, y: 240 } }, cx);
    panel.released(cx);
    expect((panel.pan.y - 500) * 1.5).toBeCloseTo(60, 6);
    const before = panel.detailsShown(true);
    panel.resizeStarted({ position: { x: 900, y: 10 } }, true, cx);
    panel.resizeMoved({ position: { x: 840, y: 10 } }, cx);
    expect((panel.resizing.size - before) * 1.5).toBeCloseTo(60, 6);
  });

  test("two fingers move it as far as they go, and the wheel zooms around the pointer", () => {
    opened(WIDE);
    layOutAll({ RIGHT: [5, 4398], DOWN: [1, 2500] });
    draw();
    panel.panTo(100, 1000);
    const wheel = (more) => panel.wheel({ delta: { x: 0, y: -90 }, modifiers: {}, ...more }, cx);
    wheel({ modifiers: { shift: true } });
    expect(panel.pan.y).toBeCloseTo(1060, 6);
    const pointer = { x: 600, y: 450 };
    const under = () => (panel.pan.y + pointer.y / 1.5) / panel.zoomNow();
    const before = under();
    wheel({ local_position: pointer });
    expect(under()).toBeCloseTo(before, 6);
  });
});

describe("a card found with Find on the level in view", () => {
  test("keeps the zoom, and moves nothing when it is in view", () => {
    opened(NARROW, { detailsFolded: false });
    panel.zoomTo(1.4, cx);
    panel.panTo(0, 600);
    const { pan } = panel;
    const { id } = draw().cards.find((card) => isWhole(card.id));
    panel.jumpTo({ focus: "api", ref: id }, cx);
    expect([panel.selected, panel.pan, panel.zoomNow()]).toEqual([id, pan, 1.4]);
    panel.jumpTo({ focus: "api", ref: LAST }, cx);
    expect([panel.selected, isWhole(LAST), panel.zoomNow()]).toEqual([LAST, true, 1.4]);
  });

  test("unfolds the details, and is a step to go back from", () => {
    opened(NARROW, { selected: "f:api/file00.ts" });
    panel.jumpTo({ focus: "api", ref: "f:api/file02.ts" }, cx);
    expect(panel.detailsFolded).toBe(false);
    panel.travel(-1, cx);
    expect([panel.focus, panel.selected]).toEqual(["api", "f:api/file00.ts"]);
  });
});
