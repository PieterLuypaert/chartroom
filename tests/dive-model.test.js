import { describe, expect, test } from "bun:test";
import { cameraAt, eased, nearZoom } from "../mods/chartroom/dive-model.js";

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

  test("starts and lands gently", () => {
    expect([eased(0), eased(0.5), eased(1)]).toEqual([0, 0.5, 1]);
    expect(eased(0.1)).toBeLessThan(0.01);
    expect(eased(0.9)).toBeGreaterThan(0.99);
  });
});
