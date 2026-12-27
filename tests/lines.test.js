import { describe, expect, test } from "bun:test";
import "./fake-gpui.js";

const { frameOf, ringBoxes, ringRadius, strokePaths, strokeSteps, thinned } = await import("../mods/chartroom/lines.js");

const lines = [
  { key: "a", from: "n:a", to: "n:b", points: [[140, 40], [200, 40], [200, 160], [300, 160]] },
  { key: "b", from: "n:a", to: "n:c", points: [[140, 60], [420, 220]] },
];
const laid = { left: 100, width: 500, height: 250, zoom: 0.9, lines };
const frame = frameOf(laid);

function paintedIn(paths, { left, width, height }) {
  const at = (value, size, origin) => (typeof value === "string" ? origin + (Number.parseFloat(value) / 100) * size : value);
  return paths.map(({ kind, commands }) => [kind, commands.map(([name, ...args]) => {
    return [name, ...args.map((value, index) => (index % 2 ? at(value, height, 0) : at(value, width, left)))];
  })]);
}

function expectClose(got, wanted) {
  const flat = (paths) => paths.flat(3);
  expect(flat(got).length).toBe(flat(wanted).length);
  flat(got).forEach((value, index) => (typeof value === "number" ? expect(value).toBeCloseTo(flat(wanted)[index], 2) : expect(value).toBe(flat(wanted)[index])));
}

const placedIn = (boxes, { left, width, height }) => boxes.map((box) => {
  const [x, y, across, down] = [[box.left, width], [box.top, height], [box.width, width], [box.height, height]].map(([share, whole]) => (Number.parseFloat(share) / 100) * whole);
  return { x: left + x + across / 2, y: y + down / 2, across, down, border: box.border };
});

describe("ringBoxes", () => {
  test("puts a round ring on both ends of every line, at every zoom and place", () => {
    const places = Array.from({ length: 40 }, (_, i) => ({ points: [[i * 37.3 + 0.1, i * 11.7], [i * 21.9, 900 - i * 13.3]] }));
    const around = { left: 30, width: 1500, height: 900 };
    for (const zoom of [0.3, 0.6, 0.89, 1, 1.5]) {
      const rings = placedIn(ringBoxes(places, zoom, around), around);
      expect(rings.length).toBe(80);
      rings.forEach(({ x, y, across, down, border }, index) => {
        const [wantedX, wantedY] = places[Math.floor(index / 2)].points.at(index % 2 ? -1 : 0);
        expect([x, y]).toEqual([expect.closeTo(wantedX, 2), expect.closeTo(wantedY, 2)]);
        expect(across).toBeCloseTo(2 * ringRadius(zoom) + border, 2);
        expect(down).toBeCloseTo(across, 2);
      });
    }
  });
});

describe("lines drawn in shares of their frame", () => {
  const drawn = strokePaths(lines, 1.2, frame);
  const rings = ringBoxes(lines, 0.9, frame);

  test("stand where the lines drawn in pixels do", () => {
    expectClose(paintedIn(drawn, frame), paintedIn(strokePaths(lines, 1.2), frame));
  });

  test("grow along with the frame, rings staying round", () => {
    const grown = { left: 0, width: frame.width * 2, height: frame.height * 2 };
    const [stroke] = paintedIn(drawn, grown);
    expect(stroke[1][0].slice(1).map(Math.round)).toEqual([80, 80]);
    expect(stroke[1].at(-1).slice(1).map(Math.round)).toEqual([640, 440]);
    for (const { across, down, border } of placedIn(rings, grown)) {
      expect(across).toBeCloseTo(2 * (2 * 3.2 * 0.9 + border), 1);
      expect(down).toBeCloseTo(across, 1);
    }
  });
});

describe("lines built in slices", () => {
  test("come out the same as in one go, however short the slices", () => {
    const steps = strokeSteps(lines, 1.2, frame, 1, 0);
    let slices = 0;
    let step = steps.next();
    for (; !step.done; step = steps.next()) slices += 1;
    expect(slices).toBe(lines.length);
    expect(step.value).toEqual(strokePaths(lines, 1.2, frame));
  });
});

describe("thickness", () => {
  const at = (zoom) => {
    const [stroke] = strokePaths(lines, 1.2, null, thinned(zoom));
    return { line: stroke.width, edge: ringBoxes(lines, zoom, frame)[0].border, ring: ringRadius(zoom), corner: 200 - stroke.commands.find(([name]) => name === "line_to")[1] };
  };

  test("is the same at every zoom from 60% up, but for the rings, which grow", () => {
    for (const zoom of [0.6, 0.8, 1, 1.6]) expect(at(zoom)).toEqual({ line: 1.2, edge: 1.2, ring: Math.max(2.4, 3.2 * zoom), corner: 9 });
  });

  test("shrinks with the zoom below 60%, so rings side by side stay apart", () => {
    const { line, edge, ring, corner } = at(0.3);
    for (const [got, wanted] of [[line, 0.6], [edge, 0.6], [ring, 1.2], [corner, 4.5]]) expect(got).toBeCloseTo(wanted, 10);
  });
});
