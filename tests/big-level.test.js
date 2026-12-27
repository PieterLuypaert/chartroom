import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { readChart } from "../mods/chartroom/model.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { allIn, called, element, nested, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const mixins = await Promise.all(["viewport", "levels", "dive", "line-building", "details-view"].map((file) => import(`../mods/chartroom/${file}.js`)));

const t = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted"].map((name) => [name, `#${name}`]));
Object.assign(t, { dim: "#808080", accent: "#3366ff" });
const VIEW = { width: 1000, height: 700 };
const ACROSS = 20;
const [CELL_WIDTH, CELL_HEIGHT] = [300, 120];

class Panel {}
for (const mixin of mixins.flatMap((one) => Object.values(one)).filter((one) => typeof one === "function" && one.prototype)) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

const hadWindow = globalThis.window;
let panel;
let turns;
let isTold;
const cx = {
  notify: () => (isTold = true),
  new: nested,
  spawn: (work) => void work(cx),
  timer: { after: (_ms, work) => turns.push(work) },
};

beforeAll(() => {
  globalThis.window = { paint_path: (path) => element("path", path) };
  herdr.theme = () => t;
});
afterAll(() => {
  resetHerdr();
  if (hadWindow === undefined) delete globalThis.window;
  else globalThis.window = hadWindow;
});
beforeEach(() => {
  turns = [];
  isTold = false;
});

const place = (index) => [20 + CELL_WIDTH * (index % ACROSS), 40 + CELL_HEIGHT * Math.floor(index / ACROSS)];

function opened(cards, links, zoom = 1) {
  const nodes = Array.from({ length: cards }, (_, index) => ({ id: `p${index}`, parent: null, label: `Part ${index}`, kind: "feature", summary: `What part ${index} does for the others, in more words than fit on one line.`, stats: { files: 1 } }));
  const files = nodes.map(({ id }) => ({ p: `${id}.ts`, n: id, loc: 1, name: id, d: "" }));
  const chart = readChart(JSON.stringify({ schema: "chartroom/chart@1", name: "Harbour", summary: "", meta: {}, nodes, files, links: links.map(([a, b]) => ({ a: `f:p${a}.ts`, b: `f:p${b}.ts`, w: 1 })) }));
  const level = levelOf(chart, null);
  const at = Object.fromEntries(nodes.map(({ id }, index) => [`n:${id}`, place(index)]));
  const lines = Object.fromEntries(level.lines.map(({ key, from, to }) => [key, [[at[from][0] + 236, at[from][1] + 39], [at[to][0], at[to][1] + 39]]]));
  panel = Object.assign(new Panel(), {
    chart, chartVersion: 1, focus: null, selected: null, hovered: null, size: VIEW, viewSize: VIEW, hasSize: true, detailsFolded: true, headingHeight: 100 * zoom, layouts: new Map(), laying: new Set(), plain: new Map(), plainLaying: new Set(),
    zoom, pan: { x: 0, y: 0 }, levelCount: 0, litCount: 0, moveCount: 0, wheelCount: 0, dive: null, isEntering: false, isLitEntering: false, isMoving: false, isWheeling: false, linesShown: new Map(), linesWanted: new Map(), lineViews: new Map(), areLinesBuilding: false,
    impactOn: null, impactHere: () => panel.impactOn, changesOn: () => null, lighted: () => new Set(), cardsRead: () => new Set(), cardsWithNews: () => new Set(),
  });
  panel.layouts.set(panel.levelKey(null, "RIGHT"), { width: 40 + CELL_WIDTH * ACROSS, height: 60 + CELL_HEIGHT * Math.ceil(cards / ACROSS), cards: at, lines });
}

const draw = () => panel.canvas(t, panel.view(null), cx);
const cardsOn = (root) => allIn(root).flatMap((one) => called(one, "id").map(([id]) => id)).filter((id) => /^card-/.test(id));
const strokesIn = (root, id) => allIn(withId(root, id) ?? element("none")).filter((one) => one.kind === "path").map((one) => one.made[0]);
const linesIn = (root, id = "lines") => strokesIn(root, id).flatMap((path) => path.commands.filter(([name]) => name === "move_to")).length;

const ringsIn = (root, id) => allIn(withId(root, id) ?? element("none")).filter((one) => called(one, "rounded_full").length);

async function turn() {
  const now = turns;
  turns = [];
  for (const work of now) work(cx);
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

async function settle() {
  draw();
  for (let i = 0; turns.length; i += 1) {
    if (i > 5000) throw new Error("the lines never settle");
    await turn();
    if (isTold) draw();
    isTold = false;
  }
}

const chain = (cards, each = 2) => Array.from({ length: cards * each }, (_, index) => [index % cards, (index + 1 + Math.floor(index / cards)) % cards]);

describe("the cards of a big level", () => {
  const inView = (index) => {
    const [x, y] = place(index);
    return x + 236 > 0 && x < VIEW.width && y + 100 + 78 > 0 && y + 100 < VIEW.height;
  };

  test("are drawn only where they are in sight, all of those and few others", () => {
    for (const count of [150, 600]) {
      opened(count, []);
      const drawn = cardsOn(draw());
      const seen = Array.from({ length: count }, (_, index) => index).filter(inView).map((index) => `card-n:p${index}`);
      expect(seen.length).toBeGreaterThan(10);
      expect(drawn).toEqual(expect.arrayContaining(seen));
      expect(drawn.length).toBeLessThan(40);
    }
  });

  test("come in sight as the level is dragged", () => {
    opened(600, []);
    draw();
    panel.panTo(3000, 1500);
    const drawn = cardsOn(draw());
    expect(drawn).toContain("card-n:p291");
    expect(drawn).not.toContain("card-n:p0");
  });

  test("stay all drawn on a level of 60", () => {
    opened(60, []);
    expect(cardsOn(draw()).length).toBe(60);
  });

  test("keep the one under the pointer when it goes out of sight, so that it hears the pointer leave", () => {
    opened(150, []);
    draw();
    panel.hovered = "n:p0";
    panel.panTo(3000, 0);
    expect(cardsOn(draw())).toContain("card-n:p0");
  });

  test("say less the more of them are in sight: over 150 only their name, over 250 nothing, with the summary still in the tooltip", () => {
    const shown = (count) => {
      opened(count, [], 0.25);
      Object.assign(panel, { viewSize: { width: 2000, height: 2000 }, size: { width: 2000, height: 2000 } });
      const card = withId(draw(), "card-n:p7");
      return { words: wordsIn(card), tip: called(card, "tooltip")[0][0], canPick: called(card, "on_click").length };
    };
    const [tip, canPick] = ["What part 7 does for the others, in more words than fit on one line.", 1];
    expect(shown(150)).toEqual({ words: ["Part 7", "What part 7 does for the", "others, in more words than fit on one line."], tip, canPick });
    expect(shown(151)).toEqual({ words: ["Part 7"], tip, canPick });
    expect(shown(250)).toEqual({ words: ["Part 7"], tip, canPick });
    expect(shown(251)).toEqual({ words: [], tip: `Part 7: ${tip}`, canPick });
  });

  test("say less in the same steps when the level is laid out plainly", async () => {
    const wordsOf = async (count) => {
      opened(count, []);
      Object.assign(panel, { viewSize: { width: 2000, height: 4000 }, size: { width: 2000, height: 4000 } });
      panel.layouts.set(panel.levelKey(null, panel.direction()), { error: "too big" });
      panel.view(cx);
      await turn();
      return wordsIn(withId(draw(), "card-n:p7"));
    };
    expect(await wordsOf(150)).toEqual(["Part 7", "feature · 1 file"]);
    expect(await wordsOf(151)).toEqual(["Part 7"]);
    expect(await wordsOf(251)).toEqual([]);
  });
});

describe("the lines of a big level", () => {
  test("are built after the draw that asks for them, a slice at a time, and are all there in the end", async () => {
    opened(600, chain(600));
    let now = 0;
    const clock = spyOn(Date, "now").mockImplementation(() => (now += 1));
    try {
      const first = draw();
      expect(linesIn(first)).toBe(0);
      expect(cardsOn(first).length).toBeGreaterThan(10);
      let longest = 0;
      let count = 0;
      while (turns.length) {
        const before = now;
        await turn();
        longest = Math.max(longest, now - before);
        count += 1;
      }
      expect(count).toBeGreaterThan(40);
      expect(longest).toBeLessThan(30);
    } finally {
      clock.mockRestore();
    }
    const root = draw();
    expect(linesIn(root)).toBe(1200);
    expect(ringsIn(root, "ports").length).toBe(2400);
  });

  test("go over several views when there are many or they bend often, as Herdr limits what one may draw", async () => {
    const countIn = (view, name) => allIn(view).filter((one) => one.kind === "path").flatMap((path) => path.made[0].commands).filter(([command]) => command === name).length;
    const viewsOf = () => allIn(withId(draw(), "lines")).filter((one) => one.kind === "view");
    opened(600, chain(600));
    await settle();
    expect(viewsOf().map((view) => countIn(view, "move_to"))).toEqual([200, 200, 200, 200, 200, 200]);
    opened(150, chain(150));
    const elk = panel.layouts.values().next().value;
    for (const key of Object.keys(elk.lines)) elk.lines[key] = Array.from({ length: 30 }, (_, index) => [100 + 40 * index, index % 2 ? 100 : 300]);
    await settle();
    expect(viewsOf().map((view) => countIn(view, "move_to"))).toEqual([40, 40, 40, 40, 40, 40, 40, 20]);
  });

  test("are stretched while the level is zoomed, glides or dives, and built for the zoom it rests at", async () => {
    for (const [under, rest] of [[{ isWheeling: true }, { isWheeling: false }], [{ isMoving: true }, { isMoving: false }], [{ dive: { top: 0, isLost: true } }, { dive: null }]]) {
      opened(150, chain(150));
      await settle();
      const before = strokesIn(draw(), "lines");
      expect(before[0].width).toBe(1.2);
      Object.assign(panel, { zoom: 0.3, ...under });
      await settle();
      const zooming = draw();
      expect(strokesIn(zooming, "lines")).toEqual(before);
      expect(called(withId(zooming, "lines"), "w")).toEqual([[(40 + CELL_WIDTH * ACROSS) * 0.3]]);
      Object.assign(panel, rest);
      expect(strokesIn(draw(), "lines")[0]).toBe(before[0]);
      await settle();
      const rested = draw();
      expect(strokesIn(rested, "lines")[0].width).toBeCloseTo(0.6, 10);
      expect(linesIn(rested)).toBe(300);
    }
  });

  test("come while the level is still being zoomed when there are none yet", async () => {
    opened(150, chain(150));
    panel.isWheeling = true;
    draw();
    await turn();
    panel.zoom = 1.2;
    await settle();
    expect(linesIn(draw())).toBe(300);
  });

  test("light up for an impact over all of them, and for nothing else before they are built", async () => {
    opened(600, chain(600));
    await settle();
    const { lines } = panel.view(null).laid;
    panel.impactOn = { lines: new Set(lines.map((line) => line.key)), cards: new Map(), sources: new Set(), isUsedBy: true };
    const id = `lit-impact-${[...panel.impactOn.lines].sort().join("|")}`;
    const first = draw();
    expect([linesIn(first), linesIn(first, id)]).toEqual([1200, 0]);
    await settle();
    const root = draw();
    expect(linesIn(root, id)).toBe(1200);
    expect(strokesIn(root, id)[0].width).toBe(1.8);
  });

  test("light up for the card picked last, not for one picked while its lines were built", async () => {
    opened(150, chain(150));
    await settle();
    const litOf = (id) => {
      panel.selected = id;
      return `lit-${id}-0`;
    };
    litOf("n:p5");
    draw();
    const last = litOf("n:p70");
    await settle();
    const root = draw();
    const [x, y] = place(70);
    const { width, height } = panel.view(null).laid;
    const starts = strokesIn(root, last).flatMap((path) => path.commands.filter(([name]) => name === "move_to")).map(([, across, down]) => [(Number.parseFloat(across) / 100) * width, (Number.parseFloat(down) / 100) * height]);
    expect(starts.length).toBe(4);
    expect(starts).toContainEqual([expect.closeTo(x + 236, 1), expect.closeTo(y + 39, 1)]);
  });

  test("of the card under the pointer are as thin as the others", async () => {
    for (const [zoom, width] of [[1, 1.2], [0.3, 0.6]]) {
      opened(20, chain(20), zoom);
      panel.hovered = "n:p3";
      await settle();
      const root = draw();
      expect([strokesIn(root, "lines"), strokesIn(root, "hot-n:p3")].map(([path]) => path.width)).toEqual([width, width]);
      expect(linesIn(root, "hot-n:p3")).toBe(4);
    }
  });

  test("of another level are not shown on this one, and a level left behind is not built", async () => {
    opened(150, chain(150));
    draw();
    const old = panel.linesWanted.get("all");
    const other = levelOf(panel.chart, "p0");
    const { lines } = panel.view(null).laid;
    panel.focus = "p0";
    panel.layouts.set(panel.levelKey("p0", "RIGHT"), { width: 900, height: 300, cards: Object.fromEntries([...other.inside, ...other.outside].map((card, index) => [card.id, place(index)])), lines: Object.fromEntries(other.lines.map(({ key }) => [key, [[0, 0], [50, 50]]])) });
    await settle();
    const root = draw();
    expect(panel.linesShown.get("all").lines.length).toBe(other.lines.length);
    expect(panel.linesShown.get("all")).not.toMatchObject({ source: old.source });
    expect(linesIn(root)).toBe(other.lines.length);
    expect(other.lines.length).toBeLessThan(lines.length);
    panel.focus = null;
    expect(linesIn(draw())).toBe(0);
    await settle();
    expect(linesIn(draw())).toBe(300);
  });

  test("ask for nothing once they are there, however often the level is drawn", async () => {
    opened(150, chain(150));
    await settle();
    for (const [x, hovered] of [[10, null], [40, null], [90, null]]) {
      panel.pan = { x, y: 0 };
      panel.hovered = hovered;
      draw();
    }
    expect(turns.length).toBe(0);
  });
});
