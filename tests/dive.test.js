import { afterAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import "./fake-gpui.js";
import "./fake-herdr.js";

const { DIVE_FADE, FADE } = await import("../mods/chartroom/lines.js");
const { Levels } = await import("../mods/chartroom/levels.js");
const { Viewport } = await import("../mods/chartroom/viewport.js");
const { Dive } = await import("../mods/chartroom/dive.js");
const { Finding } = await import("../mods/chartroom/finding.js");

const graph = JSON.parse(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const harbour = { id: "harbour", parent: null, label: "Harbour", kind: "service", summary: "A big part.", stats: { files: 200 } };
const quay = { id: "harbour.quay", parent: "harbour", label: "Quay", kind: "feature", summary: "One part of it.", stats: { files: 1 } };
const berths = Array.from({ length: 200 }, (_, index) => ({ p: `harbour/${index}.ts`, n: "harbour", loc: 1, name: `Berth ${index}`, d: "" }));
const text = JSON.stringify({ ...graph, nodes: [...graph.nodes, harbour, quay], files: [...graph.files, ...berths, { p: "harbour/quay/a.ts", n: "harbour.quay", loc: 1, name: "A", d: "" }] });
const VIEW = { width: 1000, height: 700 };
const HEADING = 120;

class Panel {}
for (const mixin of [Viewport, Levels, Dive, Finding]) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

let panel;
let timers;
let clock;
let draws;
const cx = {
  notify() {
    draws += 1;
  },
  spawn: (work) => void work(cx),
  timer: { after: (ms, work) => timers.push({ at: clock + ms, work }) },
};

function draw() {
  panel.followDive();
  panel.headingSized({ height: HEADING * (panel.view(null).laid?.zoom ?? 1) }, cx);
}

function pass(ms) {
  const end = clock + ms;
  for (;;) {
    const next = timers.filter((one) => one.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    timers = timers.filter((one) => one !== next);
    clock = next.at;
    setSystemTime(new Date(1e12 + clock));
    next.work(cx);
    draw();
  }
  clock = end;
  setSystemTime(new Date(1e12 + clock));
}

async function passWorking(ms) {
  for (let at = 0; at < ms; at += 10) {
    pass(10);
    await Promise.resolve();
  }
}

const cardOn = (id) => panel.cardOf(panel.view(null), id);

function middleOnScreen(id) {
  draw();
  const { laid } = panel.view(null);
  const box = laid.cards.find((card) => card.id === id);
  return { x: box.x + box.w / 2 - panel.pan.x, y: box.y + box.h / 2 + (panel.dive?.top ?? HEADING * laid.zoom) - panel.pan.y };
}

function elkOf(level) {
  const cards = Object.fromEntries([...level.inside, ...level.outside].map((card, index) => [card.id, [20 + 260 * (index % 3), 40 + 100 * Math.floor(index / 3)]]));
  return { width: 1000, height: 500, cards, lines: {} };
}

const seen = () => ({ focus: panel.focus, zoom: panel.zoom, pan: panel.pan });
const AT_REST = { zoom: null, pan: { x: 0, y: 0 } };

beforeEach(() => {
  timers = [];
  clock = 0;
  draws = 0;
  setSystemTime(new Date(1e12));
  const chart = readChart(text);
  panel = Object.assign(new Panel(), {
    chart, chartVersion: 1, focus: null, selected: null, size: VIEW, viewSize: VIEW, hasSize: true, detailsFolded: false, detailsShown: () => 0, headingHeight: HEADING,
    layouts: new Map(), laying: new Set(), plain: new Map(), plainLaying: new Set(), levelCount: 0, litCount: 0, moveCount: 0, wheelCount: 0, levelAsked: 0, aheadCount: 0,
    zoom: null, pan: { x: 0, y: 0 }, isEntering: false, dive: null, explainSoon() {}, script: async () => "lay.js", handle: { focus() {} },
  });
  for (const focus of [null, "site", "site.pages", "api", "api.routes", "harbour", "harbour.quay"]) panel.layouts.set(panel.levelKey(focus, "RIGHT"), elkOf(levelOf(chart, focus)));
  panel.view(null);
});

afterAll(() => setSystemTime());

describe("going inside", () => {
  test("travels to the card first, words and all, and only then opens it", () => {
    const start = middleOnScreen("n:api");
    panel.open(cardOn("n:api"), cx);
    expect(middleOnScreen("n:api").x).toBeCloseTo(start.x, 6);
    expect(middleOnScreen("n:api").y).toBeCloseTo(start.y, 6);
    expect(panel.zoomNow()).toBe(1);
    pass(190);
    expect(panel.focus).toBeNull();
    expect(panel.zoomNow()).toBeGreaterThan(1.4);
    pass(180);
    expect(panel.focus).toBeNull();
    expect(panel.zoomNow()).toBeCloseTo(2.5, 1);
    expect(middleOnScreen("n:api").x).toBeCloseTo(500, -1);
    expect(middleOnScreen("n:api").y).toBeCloseTo(350, -1);
    pass(40);
    expect(seen()).toEqual({ focus: "api", ...AT_REST });
    expect([panel.levelFade, panel.dive]).toEqual([DIVE_FADE, null]);
  });

  test("starts from where the level was panned and zoomed to", () => {
    panel.zoom = 1.5;
    panel.pan = { x: 100, y: 50 };
    panel.headingHeight = HEADING * 1.5;
    const start = middleOnScreen("n:api");
    panel.open(cardOn("n:api"), cx);
    draw();
    expect(panel.zoomNow()).toBe(1.5);
    expect(middleOnScreen("n:api").x).toBeCloseTo(start.x, 6);
    expect(middleOnScreen("n:api").y).toBeCloseTo(start.y, 6);
  });

  test("draws once a step: the heading growing and cards passing under the pointer ask for no draw of their own", () => {
    panel.open(cardOn("n:api"), cx);
    draw();
    pass(100);
    draws = 0;
    panel.headingSized({ height: 333 }, cx);
    panel.hover("n:db", true, cx);
    expect(draws).toBe(0);
    pass(8);
    expect(draws).toBe(1);
    pass(400);
    draws = 0;
    panel.hover("n:api.routes", true, cx);
    panel.headingSized({ height: 90 }, cx);
    expect(draws).toBe(2);
  });

  test("draws only what is in sight on the way, and the whole level at rest", () => {
    panel.viewSize = { width: 600, height: 400 };
    const { laid } = panel.view(null);
    expect(panel.laidInSight(laid)).toBe(laid);
    panel.open(cardOn("n:api"), cx);
    pass(370);
    const near = panel.laidInSight(panel.view(null).laid);
    expect(near.cards.map((card) => card.id)).toContain("n:api");
    expect(near.cards.length).toBeLessThan(laid.cards.length);
  });

  test("going back before it lands returns to what was on screen, and nothing opens after", () => {
    panel.zoom = 1.2;
    panel.pan = { x: 30, y: 10 };
    panel.open(cardOn("n:api"), cx);
    pass(200);
    expect(panel.up(cx)).toBe(true);
    expect(seen()).toEqual({ focus: null, zoom: 1.2, pan: { x: 30, y: 10 } });
    pass(1000);
    expect(seen()).toEqual({ focus: null, zoom: 1.2, pan: { x: 30, y: 10 } });
  });

  test("going back on the way into a card, begun while the level still backed away, shows the level whole", () => {
    panel.focus = "api";
    panel.view(null);
    panel.up(cx);
    pass(100);
    panel.open(cardOn("n:api"), cx);
    pass(100);
    panel.up(cx);
    pass(1000);
    expect(seen()).toEqual({ focus: null, ...AT_REST });
  });

  test("a second card opened on the way is left alone", () => {
    panel.open(cardOn("n:api"), cx);
    pass(100);
    panel.open(cardOn("n:site"), cx);
    pass(1000);
    expect(panel.focus).toBe("api");
  });

  test("a search result picked on the way wins", () => {
    panel.open(cardOn("n:api"), cx);
    pass(100);
    panel.jumpTo({ focus: "site.pages", ref: "f:site/src/pages/port.tsx" }, cx);
    pass(1000);
    expect([panel.focus, panel.selected]).toEqual(["site.pages", "f:site/src/pages/port.tsx"]);
    expect(seen()).toMatchObject(AT_REST);
  });

  test("a search result on a level still being worked out wins too", async () => {
    panel.open(cardOn("n:api"), cx);
    pass(380);
    panel.jumpTo({ focus: "jobs", ref: "f:jobs/fetch.py" }, cx);
    await passWorking(1000);
    expect([panel.focus, panel.selected]).toEqual(["jobs", "f:jobs/fetch.py"]);
  });

  test("a part still being worked out keeps its card near until it opens, and going back drops it", async () => {
    panel.open(cardOn("n:jobs"), cx);
    pass(390);
    expect(panel.focus).toBeNull();
    expect(panel.zoomNow()).toBeGreaterThan(2);
    panel.up(cx);
    await passWorking(1000);
    expect(seen()).toEqual({ focus: null, ...AT_REST });
    panel.open(cardOn("n:jobs"), cx);
    await passWorking(1000);
    expect(panel.focus).toBe("jobs");
  });

  test("a chart gone or drawn again on the way opens nothing", () => {
    panel.open(cardOn("n:api"), cx);
    pass(100);
    const { chart } = panel;
    panel.chart = readChart(text);
    timers.forEach((one) => one.work(cx));
    timers = [];
    expect(panel.chart).not.toBe(chart);
    expect(seen()).toEqual({ focus: null, ...AT_REST });
    expect(panel.dive).toBeNull();
  });
});

describe("going up", () => {
  test("starts near the card come from, which is picked, and backs away to the whole level", () => {
    panel.focus = "api";
    panel.view(null);
    panel.up(cx);
    expect([panel.focus, panel.selected]).toEqual([null, "n:api"]);
    draw();
    expect(panel.zoomNow()).toBeCloseTo(2.5, 6);
    expect(middleOnScreen("n:api").x).toBeCloseTo(500, 6);
    expect(middleOnScreen("n:api").y).toBeCloseTo(350, 6);
    pass(370);
    expect(panel.zoomNow()).toBeCloseTo(1, 1);
    expect(middleOnScreen("n:api").y).toBeCloseTo(40 + 39 + HEADING, -1);
    pass(40);
    expect(seen()).toEqual({ focus: null, ...AT_REST });
    expect([panel.levelFade, panel.dive]).toEqual([FADE, null]);
  });

  test("over several levels, by the trail, backs out of the part the trail went through", () => {
    panel.focus = "site.pages";
    panel.view(null);
    panel.goTo(null, cx);
    expect(panel.selected).toBe("n:site");
    expect(middleOnScreen("n:site").x).toBeCloseTo(500, 6);
    pass(500);
    expect(seen()).toEqual({ focus: null, ...AT_REST });
  });

  test("again before it lands goes up from there", () => {
    panel.focus = "site.pages";
    panel.view(null);
    panel.up(cx);
    pass(100);
    panel.up(cx);
    expect([panel.focus, panel.selected]).toEqual([null, "n:site"]);
    pass(500);
    expect(seen()).toEqual({ focus: null, ...AT_REST });
  });
});

describe("going up to a level larger than the view", () => {
  const tall = (columns) => {
    const level = levelOf(panel.chart, null);
    const ids = [...level.inside, ...level.outside].map((card) => card.id).filter((id) => id !== "n:api");
    const at = (index) => (columns === 1 ? [20, 40 + 300 * index] : [20 + 600 * index, 40]);
    const cards = Object.fromEntries([...ids, "n:api"].map((id, index) => [id, at(index)]));
    panel.layouts.set(panel.levelKey(null, "RIGHT"), { width: columns === 1 ? 1000 : 600 * (ids.length + 1), height: columns === 1 ? 300 * (ids.length + 1) : 500, cards, lines: {} });
  };
  const isInView = (id) => {
    const { x, y } = middleOnScreen(id);
    return x > 0 && y > 0 && x < VIEW.width && y < VIEW.height;
  };

  test("lands with the card come from in view, down a tall one and along a wide one", () => {
    for (const columns of [1, 99]) {
      tall(columns);
      panel.focus = "api";
      panel.view(null);
      panel.up(cx);
      expect(middleOnScreen("n:api").x).toBeCloseTo(500, 6);
      expect(middleOnScreen("n:api").y).toBeCloseTo(350, 6);
      pass(370);
      const nearly = middleOnScreen("n:api");
      pass(40);
      expect([panel.dive, panel.zoom, panel.selected, isInView("n:api")]).toEqual([null, null, "n:api", true]);
      expect(middleOnScreen("n:api").x).toBeCloseTo(nearly.x, -1);
      expect(middleOnScreen("n:api").y).toBeCloseTo(nearly.y, -1);
    }
  });

  test("lands with the card in view that an arrow key picked on the way", () => {
    tall(1);
    panel.focus = "api";
    panel.view(null);
    panel.up(cx);
    pass(200);
    for (const _press of [1, 2, 3]) panel.step(panel.view(cx), -1);
    expect([panel.dive === null, panel.selected]).toEqual([false, "n:site"]);
    pass(300);
    expect([panel.dive, isInView(panel.selected)]).toEqual([null, true]);
  });

  test("is there too when the way is cut short, and is where b leads back to", () => {
    tall(1);
    panel.focus = "api";
    panel.view(null);
    panel.up(cx);
    pass(100);
    const { pan } = panel.placeNow();
    panel.endDive();
    expect([panel.pan, isInView("n:api")]).toEqual([pan, true]);
  });
});

describe("the card under the pointer", () => {
  test("is none on another level until the pointer moves there, so its lines do not fade", () => {
    panel.hover("n:site", true, cx);
    panel.open(cardOn("n:site"), cx);
    expect(panel.hovered).toBe("n:site");
    pass(500);
    expect([panel.focus, panel.hovered]).toEqual(["site", null]);
  });

  test("stays the one when the same level is shown again", () => {
    panel.hover("n:site", true, cx);
    panel.showLevel(null, "n:api", cx);
    expect(panel.hovered).toBe("n:site");
  });
});

describe("opens at once, as before", () => {
  const expectAtOnce = (focus) => {
    expect(seen()).toEqual({ focus, ...AT_REST });
    expect(panel.dive).toBeNull();
  };

  test("from a level with hundreds of cards, and back up to it", () => {
    panel.focus = "harbour";
    panel.view(null);
    panel.open(cardOn("n:harbour.quay"), cx);
    expectAtOnce("harbour.quay");
    panel.up(cx);
    expectAtOnce("harbour");
  });

  test("up to a level not laid out yet", () => {
    panel.focus = "api";
    panel.view(null);
    panel.layouts.delete(panel.levelKey(null, "RIGHT"));
    panel.up(cx);
    expectAtOnce(null);
  });

  test("a search result", () => {
    panel.jumpTo({ focus: "api.routes", ref: "f:api/src/routes/tides.ts" }, cx);
    expectAtOnce("api.routes");
    expect(panel.levelFade).toBe(FADE);
  });
});
