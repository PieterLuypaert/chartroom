import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { impactOf, impactOn } from "../mods/chartroom/impact-model.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, wordsIn } from "./fake-gpui.js";

const { impactFor } = await import("../mods/chartroom/chart.js");
const { elkCard, plainCard, wordsOn } = await import("../mods/chartroom/cards.js");

const chart = readChart(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));

const part = { id: "n:site", kind: "ui", isInside: true, label: "Website", stats: { files: 6 }, w: 188 };
const file = { id: "f:site/a.js", kind: "file", isInside: true, label: "a.js", path: "site/a.js", routes: [], w: 188 };
const service = { id: "n:mail", kind: "external", label: "Mail", w: 150 };

const firstWords = (box, isUsedBy, files) => {
  const impact = { isUsedBy, sources: new Set(["n:api"]), cards: new Map([[box.id, { steps: 1, files }]]) };
  return wordsOn({ ...box, ...impactFor(box, impact) }, "DOWN", 1).lines[0];
};

describe("a description on a card", () => {
  const linesOf = (summary) => wordsOn({ kind: "feature", isInside: true, label: "Orders", names: ["Orders"], w: 236, summary, stats: {} }, "RIGHT", 1).lines;

  test("in Chinese or Japanese takes both of its lines", () => {
    for (const summary of ["接收商店的订单，并把它们发送到厨房和司机那里。", "お店の注文を受け取り、厨房と配達の人に送ります。"]) {
      const lines = linesOf(summary);
      expect([lines.length, lines.join("")]).toEqual([2, summary]);
      expect(lines[0].length).toBeWithin(12, 16);
      expect(lines[1]).not.toMatch(/^[、。，]/);
    }
  });

  test("goes on at a space in another language, and a long name in it does not", () => {
    expect(linesOf("Takes the orders of the shop and sends them to the kitchen.")).toEqual(["Takes the orders of the shop", "and sends them to the kitchen."]);
    expect(linesOf("packages/orders/src/services/incoming-orders.ts sends them")).toEqual(["packages/orders/src/services/incoming-orders.ts", "sends them"]);
    expect(linesOf("Orders")).toEqual(["Orders"]);
  });
});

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

  test("on a wide chart too, also on a card without a description", () => {
    const linesOf = (box) => wordsOn({ ...box, summary: "", isUsedBy: true, impact: { steps: 2, files: 1 } }, "RIGHT", 1).lines;
    expect([linesOf({ ...file, path: "index.ts", label: "Index" }), linesOf(part)]).toEqual([["affected"], ["1 of 6 files affected"]]);
    expect(wordsOn({ ...file, path: "index.ts", label: "Index", summary: "" }, "RIGHT", 1).lines).toEqual([]);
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

describe("a card with a long name", () => {
  const t = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent"].map((name) => [name, `#${name}`]));
  const long = { ...part, id: "n:panel", label: "Chart panel in Herdr", summary: "Shows the chart.", names: ["Chart panel in", "Herdr"], isOpenable: true, x: 0, y: 0, h: 64 };
  const draw = (box, direction = "DOWN", zoom = 1) => elkCard(t, box, false, () => {}, () => {}, zoom, direction);
  const linesIn = (root) => allIn(root).filter((one) => called(one, "truncate").length);
  const reached = { isUsedBy: true, impact: { steps: 1, files: 4 } };

  test("shows both lines and what was under the name, at every zoom in step", () => {
    for (const zoom of [0.6, 1, 1.5]) {
      const root = draw(long, "DOWN", zoom);
      expect(wordsIn(root)).toEqual(["Chart panel in", "Herdr", "app · 6 files"]);
      for (const line of linesIn(root).slice(0, 2)) {
        expect(called(line, "text_size")).toEqual([[13 * zoom]]);
        expect(called(line, "line_height")).toEqual([[`${16 * zoom}px`]]);
      }
    }
  });

  test("keeps its size left to right: the name takes the place of the summary's second line", () => {
    expect(wordsIn(draw({ ...long, w: 236, h: 78, summary: "Shows the chart, and all of what is on it, in a panel beside the terminal." }, "RIGHT"))).toEqual(["Chart panel in", "Herdr", "Shows the chart, and all of what is on it, in a panel beside the terminal."]);
    const routed = { ...file, names: ["Tide", "requests"], summary: "Answers.", routes: [{ m: "GET", p: "/tides" }, { m: "GET", p: "/ports" }], w: 236, h: 78 };
    expect(wordsIn(draw(routed, "RIGHT"))).toEqual(["Tide", "requests", "GET", "/tides", "+1"]);
    expect(wordsIn(draw({ ...routed, ...reached }, "RIGHT"))).toEqual(["1", "Tide", "requests", "affected"]);
  });

  test("still says how much an impact reaches", () => {
    expect(wordsIn(draw({ ...long, ...reached }))).toEqual(["1", "Chart panel in", "Herdr", "4 of 6 files affected"]);
  });

  test("has both lines on a slim card too", () => {
    expect(wordsIn(draw({ ...service, names: ["Mail that goes", "to everyone"], label: "Mail that goes to everyone", x: 0, y: 0, h: 42 }))).toEqual(["Mail that goes", "to everyone"]);
  });

  test("is drawn as before when its name is short", () => {
    const plain = JSON.stringify(draw({ ...long, names: undefined }));
    expect(JSON.stringify(draw({ ...long, names: ["Chart panel in Herdr"] }))).toBe(plain);
  });

  test("says its whole name under the pointer only where it is still cut", () => {
    const tip = (more) => called(draw({ ...long, ...more }), "tooltip")[0][0];
    expect(tip({})).toBe("Shows the chart.");
    expect(tip({ isCut: true })).toBe("Chart panel in Herdr: Shows the chart.");
    expect(tip({ isCut: true, summary: "" })).toBe("Chart panel in Herdr");
    expect(tip({ isCut: true, chain: ["n:a", "n:b"] })).toMatch(/^Chart panel in Herdr: /);
  });
});

describe("a card with something new", () => {
  const t = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent", "done"].map((name) => [name, `#${name}`]));
  const place = { x: 0, y: 0, h: 64, summary: "Shows the tides." };
  const wide = { w: 236, h: 78 };
  const draw = (box, direction = "DOWN") => elkCard(t, { ...place, ...box }, false, () => {}, () => {}, 1, direction);
  const plain = (box) => plainCard(t, { ...place, ...box }, false, () => {}, () => {});
  const inGreen = (root) => allIn(root).filter((one) => called(one, "text_color")[0]?.[0] === "#done").flatMap(wordsIn);

  test("says it in green in place of the grey line where cards are narrow", () => {
    for (const root of [draw({ ...part, change: "2 new · 4 changed" }), plain({ ...part, change: "2 new · 4 changed" })]) {
      expect(wordsIn(root)).toEqual(["Website", "2 new · 4 changed"]);
      expect(inGreen(root)).toEqual(["2 new · 4 changed"]);
    }
  });

  test("says it above the summary where cards are wide, and keeps the size of the card", () => {
    const long = "Shows the tides, and all of what goes with them, for every port along the coast.";
    expect(wordsIn(draw({ ...part, ...wide, summary: long, change: "4 changed" }, "RIGHT"))).toEqual(["Website", "4 changed", long]);
    expect(wordsIn(draw({ ...part, ...wide, names: ["Website of", "the tides"], change: "4 changed" }, "RIGHT"))).toEqual(["Website of", "the tides", "4 changed"]);
    const routed = { ...file, ...wide, routes: [{ m: "GET", p: "/tides" }], change: "new" };
    expect(wordsIn(draw(routed, "RIGHT"))).toEqual(["a.js", "new", "GET", "/tides"]);
    expect(wordsIn(draw({ ...part, ...wide, summary: "", change: "4 changed" }, "RIGHT"))).toEqual(["Website", "4 changed", "app · 6 files"]);
  });

  test("steps aside for an impact, and is not said on the slim cards around a level", () => {
    const reached = { isUsedBy: true, impact: { steps: 1, files: 4 }, change: "2 new" };
    for (const root of [draw({ ...part, ...reached }), plain({ ...part, ...reached }), draw({ ...part, ...wide, ...reached }, "RIGHT")]) {
      expect(wordsIn(root)).toContain("4 of 6 files affected");
      expect([wordsIn(root).includes("2 new"), inGreen(root)]).toEqual([false, []]);
    }
    expect([draw({ ...service, change: "2 new" }), plain({ ...service, change: "2 new" })].flatMap(inGreen)).toEqual([]);
  });

  test("is drawn as before with nothing new on it", () => {
    for (const box of [part, file, service]) {
      for (const direction of ["DOWN", "RIGHT"]) expect(JSON.stringify(draw({ ...box, change: null }, direction))).toBe(JSON.stringify(draw(box, direction)));
      expect(JSON.stringify(plain({ ...box, change: null }))).toBe(JSON.stringify(plain(box)));
    }
  });
});
