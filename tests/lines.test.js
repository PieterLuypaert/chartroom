import { describe, expect, mock, test } from "bun:test";

const recorder = (kind) => {
  const commands = [];
  const builder = new Proxy({}, {
    get: (_target, name) => (...args) => {
      if (name === "build") return { kind, commands };
      commands.push([name, ...args]);
      return builder;
    },
  });
  return builder;
};
mock.module("gpui-kit", () => ({ PathBuilder: { stroke: () => recorder("stroke"), fill: () => recorder("fill") } }));
const { frameOf, geometryOf, litGeometryOf, ringPaths, strokePaths } = await import("../mods/chartroom/lines.js");

const lines = [
  { key: "a", from: "n:a", to: "n:b", points: [[140, 40], [200, 40], [200, 160], [300, 160]] },
  { key: "b", from: "n:a", to: "n:c", points: [[140, 60], [420, 220]] },
];
const laid = { left: 100, width: 500, height: 250, zoom: 0.9, lines };
const frame = frameOf(laid);

function paintedIn(paths, { left, width, height }) {
  const at = (value, size, origin) => (typeof value === "string" ? origin + (Number.parseFloat(value) / 100) * size : value);
  return paths.map(({ kind, commands }) => [kind, commands.map(([name, ...args]) => {
    const isArc = name === "arc_to";
    const start = isArc ? [at(args[0], width, 0), at(args[1], height, 0), ...args.slice(2, 5)] : [];
    return [name, ...start, ...(isArc ? args.slice(5) : args).map((value, index) => (index % 2 ? at(value, height, 0) : at(value, width, left)))];
  })]);
}

function expectClose(got, wanted) {
  const flat = (paths) => paths.flat(3);
  expect(flat(got).length).toBe(flat(wanted).length);
  flat(got).forEach((value, index) => (typeof value === "number" ? expect(value).toBeCloseTo(flat(wanted)[index], 2) : expect(value).toBe(flat(wanted)[index])));
}

describe("lines drawn in shares of their frame", () => {
  const drawn = [...strokePaths(lines, 1.2, frame), ...ringPaths(lines, 0.9, frame)];

  test("stand where the lines drawn in pixels do", () => {
    expectClose(paintedIn(drawn, frame), paintedIn([...strokePaths(lines, 1.2), ...ringPaths(lines, 0.9)], frame));
  });

  test("grow along with the frame, dots staying round", () => {
    const grown = { left: 0, width: frame.width * 2, height: frame.height * 2 };
    const [stroke, ring] = paintedIn(drawn, grown);
    expect(stroke[1][0].slice(1).map(Math.round)).toEqual([80, 80]);
    expect(stroke[1].at(-1).slice(1).map(Math.round)).toEqual([640, 440]);
    const arc = ring[1].find(([name]) => name === "arc_to");
    expect(arc[1]).toBeCloseTo(arc[2], 2);
    expect(arc[1]).toBeCloseTo(2 * 3.2 * 0.9, 2);
  });
});

describe("litGeometryOf", () => {
  test("draws the lit lines once, and again only when others are lit", () => {
    geometryOf(laid, lines, 0.9);
    const first = litGeometryOf(laid, [lines[0]], 0.9);
    expect(litGeometryOf(laid, [lines[0]], 0.9)).toBe(first);
    const other = litGeometryOf(laid, [lines[1]], 0.9);
    expect(other.strokes[0].commands[0]).toEqual(["move_to", 140, 60]);
    expect(litGeometryOf(laid, [], 0.9)).toMatchObject({ strokes: [], rings: [] });
  });
});
