import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { impactOf, impactOn } from "../mods/chartroom/impact-model.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import "./fake-gpui.js";

const { impactFor } = await import("../mods/chartroom/chart.js");
const { wordsOn } = await import("../mods/chartroom/cards.js");

const chart = readChart(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));

const part = { id: "n:site", kind: "ui", isInside: true, label: "Website", stats: { files: 6 }, w: 188 };
const file = { id: "f:site/a.js", kind: "file", isInside: true, label: "a.js", path: "site/a.js", routes: [], w: 188 };
const service = { id: "n:mail", kind: "external", label: "Mail", w: 150 };

const firstWords = (box, isUsedBy, files) => {
  const impact = { isUsedBy, sources: new Set(["n:api"]), cards: new Map([[box.id, { steps: 1, files }]]) };
  return wordsOn({ ...box, ...impactFor(box, impact) }, "DOWN", 1).lines[0];
};

describe("what a card says under an impact", () => {
  test("with Used by on: how much of it is affected", () => {
    expect(firstWords(part, true, 4)).toBe("4 of 6 files affected");
    expect(firstWords({ ...part, stats: undefined }, true, 1)).toBe("1 file affected");
    expect(firstWords(file, true, 1)).toBe("affected");
    expect(firstWords(service, true, 0)).toBe("affected");
  });

  test("with Uses on: how much of it is used, as nothing there is affected", () => {
    expect(firstWords(part, false, 4)).toBe("4 of 6 files used");
    expect(firstWords({ ...part, stats: undefined }, false, 1)).toBe("1 file used");
    expect(firstWords(file, false, 1)).toBe("used");
    expect(firstWords(service, false, 0)).toBe("used");
  });

  test("the card asked about is the source both ways", () => {
    for (const isUsedBy of [true, false]) expect(firstWords({ ...part, id: "n:api" }, isUsedBy, 0)).toBe("source");
  });

  test("follows the way the impact was asked", () => {
    const level = levelOf(chart, null);
    const cards = [...level.inside, ...level.outside];
    const said = (direction) => {
      const impact = impactOn(chart, level, impactOf(chart, "n:api", { direction }));
      return cards.filter((card) => impact.cards.has(card.id) && !impact.sources.has(card.id)).map((card) => wordsOn({ ...card, w: 188, ...impactFor(card, impact) }, "DOWN", 1).lines[0]);
    };
    expect(said("usedBy").length).toBeGreaterThan(0);
    expect(said("uses").length).toBeGreaterThan(0);
    for (const words of said("usedBy")) expect(words).toMatch(/affected$/);
    for (const words of said("uses")) expect(words).toMatch(/used$/);
  });
});
