import { describe, expect, test } from "bun:test";
import { cameraAt, eased, inSight, nearZoom } from "../mods/chartroom/dive-model.js";

describe("nearZoom", () => {
  const view = { width: 1000, height: 800 };

  test("brings a card to most of the view, no nearer than 250%", () => {
    expect(nearZoom({ card: { w: 400, h: 100 }, view, zoom: 1 })).toBe(2);
    expect(nearZoom({ card: { w: 236, h: 78 }, view, zoom: 1 })).toBe(2.5);
  });

  test("never backs away from a card that is near already", () => {
    expect(nearZoom({ card: { w: 900, h: 300 }, view, zoom: 1.6 })).toBe(1.6);
  });
});

describe("cameraAt", () => {
  const seen = { far: 0.8, near: 2, middle: { x: 200, y: 650 }, view: { width: 1000, height: 800 } };

  test("starts from what is on screen and ends with the card in the middle", () => {
    expect(cameraAt({ ...seen, share: 0 })).toEqual({ zoom: 0.8, at: { x: 200, y: 650 } });
    const end = cameraAt({ ...seen, share: 1 });
    expect(end.zoom).toBeCloseTo(2, 9);
    expect(end.at).toEqual({ x: 500, y: 400 });
  });

  test("goes straight at the card: one point of the chart stays where it is", () => {
    const still = (share) => {
      const { zoom, at } = cameraAt({ ...seen, share });
      const scale = zoom / seen.far;
      return (at.x - scale * seen.middle.x) / (1 - scale);
    };
    expect(still(0.3)).toBeCloseTo(still(0.9), 6);
  });

  test("only moves across when the card is near enough already", () => {
    expect(cameraAt({ ...seen, near: 0.8, share: 0.5 })).toEqual({ zoom: 0.8, at: { x: 350, y: 525 } });
  });

  test("starts and lands gently, with no burst halfway", () => {
    expect(eased(0)).toBe(0);
    expect(eased(0.5)).toBeCloseTo(0.5, 9);
    expect(eased(1)).toBe(1);
    expect(eased(0.05)).toBeLessThan(0.01);
    expect(eased(0.95)).toBeGreaterThan(0.99);
    expect((eased(0.51) - eased(0.49)) / 0.02).toBeLessThan(1.6);
  });
});

describe("inSight", () => {
  const card = (id, x, y) => ({ id, x, y, w: 200, h: 80 });
  const sight = { origin: { x: -1000, y: -400 }, view: { width: 800, height: 600 } };

  test("keeps the cards at least partly in the view, on every side", () => {
    const cards = [card("in", 1100, 600), card("left edge", 850, 600), card("right edge", 1790, 600), card("top edge", 1100, 330), card("bottom edge", 1100, 990)];
    expect(inSight(cards, sight)).toEqual(cards);
  });

  test("drops the ones well out of it, on every side", () => {
    expect(inSight([card("left", 700, 600), card("right", 1900, 600), card("over", 1100, 200), card("under", 1100, 1100)], sight)).toEqual([]);
  });
});
