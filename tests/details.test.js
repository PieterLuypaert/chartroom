import { afterEach, describe, expect, test } from "bun:test";
import { detailsOf } from "../mods/chartroom/level-model.js";
import { allIn, called, click, element, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { detailsView } = await import("../mods/chartroom/details.js");
const { DetailsView } = await import("../mods/chartroom/details-view.js");
const { Viewport } = await import("../mods/chartroom/viewport.js");

const t = Object.fromEntries(["hover", "border", "foreground", "muted", "dim", "accent"].map((name) => [name, `#${name}`]));
const SIDES = [["Uses", "to"], ["Used by", "from"]];

const ASK = { conversations: [], suggestions: [], canAsk: false, reason: "", subject: "it" };

const card = (index) => ({ id: `n:p${index}`, kind: "feature", label: `Part ${index}`, summary: "", isOpenable: false });

function levelWith(side, count) {
  const inside = Array.from({ length: count + 2 }, (_, index) => card(index));
  const linesOf = (hub) => inside.slice(2).map(({ id }, index) => ({ from: side === "to" ? hub : id, to: side === "to" ? id : hub, weight: index + 1, labels: [] }));
  return { inside, outside: [], lines: [...linesOf("n:p0"), ...linesOf("n:p1")] };
}

function drawn(side, count, { picked = "n:p0", onPick = () => {} } = {}) {
  return detailsView({ t, details: detailsOf(levelWith(side, count), picked), onPick, ask: ASK });
}

class Panel {}
for (const mixin of [Viewport, DetailsView]) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

function panelWith(side, count) {
  const panel = Object.assign(new Panel(), {
    selected: "n:p0", detailsFolded: false, detailsDragged: { width: null, height: null }, size: { width: 460, height: 800 }, pan: { x: 0, y: 0 }, told: 0,
    isWide: () => false, askView: () => ASK, impactAsk: () => null, overChart: () => [], canvas: () => element("canvas"),
  });
  const draw = () => panel.chartBody(t, { level: levelWith(side, count), laid: null });
  const size = (height) => called(withId(draw(), "details"), "on_size_change")[0][0]({ width: 460, height }, { notify: () => (panel.told += 1) });
  return { panel, draw, size };
}

const listIn = (root) => allIn(root).find((one) => one.kind === "v_virtual_list");
const boxOf = (root) => allIn(root).find((one) => one.kids.includes(listIn(root)));

afterEach(resetHerdr);

describe.each(SIDES)("a long list of %s", (title, side) => {
  test("costs a draw the same however many cards are in it, and says how many there are", () => {
    const sizes = [100, 800].map((count) => allIn(drawn(side, count)).length);
    expect(sizes[1]).toBe(sizes[0]);
    expect(wordsIn(drawn(side, 800))).toContain(`${title}  800`);
  });

  test("has every card in it, in order, and a click picks the one clicked", () => {
    const picked = [];
    const [, count, , keyOf, rowsOf] = listIn(drawn(side, 800)).made;
    const [[clicked]] = called(listIn(drawn(side, 800, { onPick: (card, isOpening) => picked.push([card.label, isOpening]) })), "on_item_click");
    expect(count).toBe(800);
    const rows = [[0, 400], [400, 800]].flatMap(([start, end]) => rowsOf({ start, end }));
    expect(rows.map(wordsIn)).toEqual(Array.from({ length: 800 }, (_, index) => [`Part ${index + 2}`, index ? `${index + 1} links` : "1 link"]));
    for (const index of [0, 431, 799]) clicked(keyOf(index), {});
    expect(picked).toEqual([["Part 2", false], ["Part 433", false], ["Part 801", false]]);
  });

  test("scrolls by itself, and leaves room beside it to scroll the details, however low they are", () => {
    let stopped = 0;
    called(boxOf(drawn(side, 800)), "on_scroll_wheel")[0][0]({}, { stop_propagation: () => (stopped += 1) });
    expect(stopped).toBe(1);
    const { draw, size } = panelWith(side, 800);
    const heightIn = (room) => (size(room), called(boxOf(draw()), "h")[0][0]);
    expect([700, 350, 230, 195, 97].map((room) => [room, heightIn(room)])).toEqual([[700, 294], [350, 294], [230, 154], [195, 126], [97, 70]]);
    herdr.settings = () => ({ zoom: 2 });
    expect(heightIn(460)).toBe(154);
  });

  test("asks for another draw only when the height of the details changes its own", () => {
    const { panel, size } = panelWith(side, 800);
    for (const height of [230, 231, 700, 900]) size(height);
    expect(panel.told).toBe(2);
  });

  test("keeps its place apart from the list of another card", () => {
    const [one, other] = ["n:p0", "n:p1"].map((picked) => drawn(side, 800, { picked }));
    expect(listIn(one).made[0]).not.toBe(listIn(other).made[0]);
    for (const root of [one, other]) expect(allIn(root).find((one) => one.kind === "Scrollbar").made).toEqual([listIn(root).made[0]]);
  });
});

test.each(SIDES)("up to 60 cards of %s are all rows of the details, each picked by a click", (_title, side) => {
  const picked = [];
  const root = drawn(side, 60, { onPick: (card, isOpening) => picked.push([card.label, isOpening]) });
  expect(listIn(root)).toBeUndefined();
  for (const index of [2, 61]) click(root, `${side}-n:p${index}`, {});
  expect(picked).toEqual([["Part 2", false], ["Part 61", false]]);
  expect(allIn(root).filter((one) => called(one, "id").some(([id]) => id.startsWith(`${side}-n:`))).length).toBe(60);
  expect(listIn(drawn(side, 61))).toBeDefined();
});
