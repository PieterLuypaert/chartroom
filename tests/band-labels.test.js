import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { layOutLevels } from "../draw/lay.js";
import { stepAside } from "../mods/chartroom/band-labels.js";
import { elkLevel, fromElk } from "../mods/chartroom/layout.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { widthOf } from "../mods/chartroom/letters.js";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, element, wordsIn } from "./fake-gpui.js";

const { chartView } = await import("../mods/chartroom/chart.js");

const chart = readChart(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const band = { label: "Uses", count: 5, x: 20, y: 100, w: 600 };
const cards = [{ x: 20, y: 124, w: 150, h: 28 }, { x: 200, y: 20, w: 150, h: 40 }];
const down = (x) => ({ points: [[x, 0], [x, 124]] });
const along = (y) => ({ points: [[600, y], [0, y]] });

describe("a band's label", () => {
  test("stays over the start of its band when no line comes near", () => {
    expect(stepAside(band, cards, [down(300), along(60)])).toEqual([0, 0]);
    expect(stepAside(band, cards, [])).toEqual([0, 0]);
  });

  test("steps beside a line that comes down through it", () => {
    const [across, off] = stepAside(band, cards, [down(24)]);
    expect(off).toBe(0);
    expect(band.x + across).toBeGreaterThan(24);
    expect(across).toBeLessThanOrEqual(12);
  });

  test("steps over a line that runs along it, clear of every card", () => {
    const [across, off] = stepAside(band, cards, [along(109)]);
    expect(across).toBe(0);
    expect(off).toBeLessThan(0);
    expect(band.y + off + 17).toBeLessThanOrEqual(109);
    const low = [{ x: 0, y: 60, w: 700, h: 36 }, cards[0]];
    expect(stepAside(band, low, [along(109)])).toEqual([0, 0]);
  });

  test("takes its rule along, and so stays where the rule would run behind a card", () => {
    const beside = { x: 300, y: 60, w: 150, h: 42 };
    expect(stepAside(band, [cards[0], { ...beside, h: 30 }], [along(109)])).toEqual([0, -8]);
    expect(stepAside(band, [cards[0], beside], [along(109)])).toEqual([0, 0]);
  });

  test("stays when only a card is near, as it always did", () => {
    expect(stepAside(band, [{ x: 300, y: 100, w: 150, h: 40 }], [down(500)])).toEqual([0, 0]);
  });

  test("does not leave the chart at the top, nor its band at the end", () => {
    expect(stepAside({ ...band, y: 0 }, [], [along(9)])[1]).toBeGreaterThan(0);
    const narrow = { ...band, w: 50 };
    const walls = [{ x: 0, y: 60, w: 700, h: 36 }, cards[0]];
    expect(stepAside(narrow, walls, [down(24)])).toEqual([0, 0]);
  });

  test("is clear of every line on every level of a chart, or leaves the line in sight", async () => {
    const focuses = [null, ...[...chart.nodes].filter(([, node]) => node.kind !== "external").map(([id]) => id)];
    const shown = ["RIGHT", "DOWN"].flatMap((direction) => focuses.map((focus) => ({ key: `${focus}:${direction}`, level: levelOf(chart, focus), direction }))).filter(({ level }) => level.inside.length);
    const layouts = await layOutLevels(shown.map(({ key, level, direction }) => elkLevel(key, level, direction)));
    let count = 0;
    for (const { key, level, direction } of shown) {
      const laid = fromElk(level, { ...layouts[key], direction }, { insideLabel: "Parts" });
      for (const one of laid.bands) {
        const [x0, x1] = [one.labelX, one.labelX + widthOf(`${one.label}  ${one.count}`, 11) + 12];
        const crossing = laid.lines.filter(({ points }) => points.some(([x, y], i) => {
          const [px, py] = points[Math.max(0, i - 1)];
          return Math.max(x, px) > x0 && Math.min(x, px) < x1 && Math.max(y, py) > one.y + 1 && Math.min(y, py) < one.y + 17;
        }));
        expect(crossing).toEqual([]);
        count += 1;
      }
    }
    expect(count).toBeGreaterThan(20);
  });

  test("keeps its place beside the cards at every zoom", () => {
    const level = levelOf(chart, null);
    const ids = [...level.inside, ...level.outside].map((card) => card.id);
    const elkWith = (points) => ({ direction: "DOWN", width: 900, height: 900, cards: Object.fromEntries(ids.map((id, i) => [id, [20, 60 + i * 90]])), lines: { [level.lines[0].key]: points } });
    const [aside, over] = [elkWith([[30, 0], [30, 900]]), elkWith([[0, 45], [900, 45]])];
    expect(fromElk(level, aside).bands[0].labelX).toBeGreaterThan(30);
    expect(fromElk(level, over).bands[0].y).toBeLessThan(36);
    for (const elk of [aside, over]) for (const zoom of [0.6, 1.5]) {
      const [first] = fromElk(level, elk).bands;
      const [one] = fromElk(level, elk, { zoom, viewWidth: 2000 }).bands;
      const left = (2000 - 900 * zoom) / 2;
      expect((one.labelX - left) / zoom).toBeCloseTo(first.labelX, 6);
      expect(one.y / zoom).toBeCloseTo(first.y, 6);
    }
  });

  test("is placed anew when it says something else", () => {
    const level = levelOf(chart, "api.routes");
    const inside = level.inside.map((card, i) => [card.id, [20, 60 + i * 90]]);
    const elk = () => ({ direction: "DOWN", width: 900, height: 900, cards: Object.fromEntries(inside), lines: { [level.lines[0].key]: [[60, 0], [60, 900]] } });
    const kept = elk();
    expect(fromElk(level, kept, { insideLabel: "In" }).bands[0]).toMatchObject({ x: 20, labelX: 20, y: 36 });
    const long = { insideLabel: "Inside the requests" };
    const [again] = fromElk(level, kept, long).bands;
    expect(again).toEqual(fromElk(level, elk(), long).bands[0]);
    expect(again.labelX).toBeGreaterThan(60);
  });
});

describe("the chart", () => {
  test("draws a label's ground under the lines and its words over them, so no line is hidden", () => {
    const t = { chrome: "#chrome", border: "#border", dim: "#dim", accent: "#accent" };
    const laid = { cards: [], lines: [{ key: "a", from: "n:a", to: "n:b", points: [[30, 0], [30, 200]] }], bands: [{ ...band, labelX: 26 }], left: 0, width: 700, height: 300, zoom: 1 };
    const kids = chartView({ t, laid, selected: null, levelKey: "1", linesFor: () => ({ strokes: [element("path")], rings: [] }) }).kids.flat();
    const line = kids.findIndex((one) => allIn(one).some(({ kind }) => kind === "path"));
    const labels = kids.map((one, index) => ({ index, words: wordsIn(one), ground: called(one, "bg").flat(), left: called(one, "left").flat() })).filter((one) => one.words.includes("Uses  5"));
    expect(allIn({ kids, calls: [] }).length).toBeGreaterThan(3);
    expect(labels.map((one) => [one.index < line, one.ground, one.left])).toEqual([[true, [t.chrome], [26]], [false, [], [26]]]);
  });
});
