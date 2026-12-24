import { describe, expect, test } from "bun:test";
import "./fake-gpui.js";

const { frameOf, geometryOf, litGeometryOf, ringPaths, ringRadius, strokePaths } = await import("../mods/chartroom/lines.js");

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

function ringsIn([, commands]) {
  const rings = [];
  let from;
  for (const [name, ...args] of commands) {
    if (name === "move_to") rings.push([(from = args)]);
    if (name !== "cubic_bezier_to") continue;
    const [to, a, b] = [args.slice(0, 2), args.slice(2, 4), args.slice(4, 6)];
    for (let i = 1; i <= 32; i += 1) {
      const [s, left] = [i / 32, 1 - i / 32];
      rings.at(-1).push([0, 1].map((k) => left ** 3 * from[k] + 3 * left ** 2 * s * a[k] + 3 * left * s ** 2 * b[k] + s ** 3 * to[k]));
    }
    from = to;
  }
  return rings.map((points) => {
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { points, x: (x0 + x1) / 2, y: (y0 + y1) / 2, across: x1 - x0, down: y1 - y0 };
  });
}

describe("ringPaths", () => {
  test("draws a round ring on both ends of every line, at every zoom and place", () => {
    const places = Array.from({ length: 40 }, (_, i) => ({ points: [[i * 37.3 + 0.1, i * 11.7], [i * 21.9, 900 - i * 13.3]] }));
    for (const zoom of [0.6, 0.89, 1, 1.5]) {
      const r = Math.max(2.4, 3.2 * zoom);
      for (const path of ringPaths(places, zoom)) {
        const rings = ringsIn([path.kind, path.commands]);
        expect(path.commands.map(([name]) => name)).not.toContain("arc_to");
        expect(rings.length).toBe(80);
        rings.forEach(({ points, x, y }, index) => {
          const [wantedX, wantedY] = places[Math.floor(index / 2)].points.at(index % 2 ? -1 : 0);
          expect([x, y]).toEqual([expect.closeTo(wantedX, 6), expect.closeTo(wantedY, 6)]);
          for (const [px, py] of points) expect(Math.abs(Math.hypot(px - wantedX, py - wantedY) - r)).toBeLessThan(0.002 * r);
        });
      }
    }
  });

  test("has the whole width and height of a ring on the curve's own ends, however roughly it is drawn", () => {
    const [path] = ringPaths([lines[0]], 1);
    const ends = path.commands.slice(0, 5).map((command) => command.slice(1, 3));
    expect(ends.map(([x, y]) => [x - 140, y - 40])).toEqual([[3.2, 0], [0, 3.2], [-3.2, 0], [0, -3.2], [3.2, 0]].map((end) => end.map((value) => expect.closeTo(value, 9))));
  });
});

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
    for (const { across, down } of ringsIn(ring)) {
      expect(across).toBeCloseTo(2 * 2 * 3.2 * 0.9, 1);
      expect(down).toBeCloseTo(across, 1);
    }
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

describe("thickness", () => {
  const at = (zoom) => {
    const one = { ...laid, zoom };
    const all = geometryOf(one, lines, zoom);
    const lit = litGeometryOf(one, lines.slice(0, 1), zoom);
    return { quiet: all.strokes[0].width, lit: lit.strokes[0].width, edge: all.rings[1].width, ring: ringRadius(zoom), corner: 200 - all.strokes[0].commands.find(([name]) => name === "line_to")[1] };
  };

  test("is the same at every zoom from 60% up, but for the rings, which grow", () => {
    for (const zoom of [0.6, 0.8, 1, 1.6]) expect(at(zoom)).toEqual({ quiet: 1.2, lit: 1.8, edge: 1.2, ring: Math.max(2.4, 3.2 * zoom), corner: 9 });
  });

  test("shrinks with the zoom below 60%, so rings side by side stay apart", () => {
    const { quiet, lit, edge, ring, corner } = at(0.3);
    for (const [got, wanted] of [[quiet, 0.6], [lit, 0.9], [edge, 0.6], [ring, 1.2], [corner, 4.5]]) expect(got).toBeCloseTo(wanted, 10);
  });
});
