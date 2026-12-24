import { PathBuilder } from "gpui-kit";

export const LINE_WIDTH = 1.2;

export const BUSY_LINES = 18;

export const LIT_LINE_WIDTH = 1.8;

export const quietAlpha = (isBusy, isFocused) => (isBusy ? (isFocused ? "26" : "4a") : isFocused ? "60" : "b0");

export const FADE = { duration: 180, easing: "ease-out" };

export const DIVE_FADE = { duration: 300, easing: "ease-out" };

export const GLIDE = { duration: 220, easing: "ease-out" };

const RADIUS = 9;

const built = new WeakMap();

export function geometryOf(laid, lines, zoom) {
  if (!built.has(laid)) built.set(laid, { strokes: strokePaths(lines, LINE_WIDTH, laid.frame), rings: laid.lines ? ringPaths(lines, zoom, laid.frame) : [] });
  return built.get(laid);
}

export function litGeometryOf(laid, lit, zoom) {
  const kept = built.get(laid);
  const isSame = kept.lit?.lines.length === lit.length && lit.every((line, index) => line === kept.lit.lines[index]);
  if (!isSame) kept.lit = { lines: lit, strokes: strokePaths(lit, LIT_LINE_WIDTH, laid.frame), rings: laid.lines ? ringPaths(lit, zoom, laid.frame) : [] };
  return kept.lit;
}

export const prebuildLines = (laid) => geometryOf(laid, laid.lines ?? laid.curves, laid.zoom ?? 1);

export const frameOf = (laid) => ({ left: laid.left, width: laid.width - laid.left, height: laid.height });

function inShares(builder, { left, width, height }) {
  const across = (value) => `${Math.round((value / width) * 1e6) / 1e4}%`;
  const down = (value) => `${Math.round((value / height) * 1e6) / 1e4}%`;
  const shares = {
    move_to(x, y) {
      builder = builder.move_to(across(x - left), down(y));
      return shares;
    },
    line_to(x, y) {
      builder = builder.line_to(across(x - left), down(y));
      return shares;
    },
    curve_to(x, y, cx, cy) {
      builder = builder.curve_to(across(x - left), down(y), across(cx - left), down(cy));
      return shares;
    },
    arc_to(rx, ry, rotation, isLarge, isSweep, x, y) {
      builder = builder.arc_to(across(rx), down(ry), rotation, isLarge, isSweep, across(x - left), down(y));
      return shares;
    },
    close() {
      builder = builder.close();
      return shares;
    },
    build: () => builder.build(),
  };
  return shares;
}

const drawnIn = (builder, frame) => (frame ? inShares(builder, frame) : builder);

export function painted(paths, colors, id, isHidden, frame = null) {
  return paths.map((path, index) => window.paint_path(path, Array.isArray(colors) ? colors[index] : colors).id(`${id}-${index}`).absolute().top(0).left(frame?.left ?? 0)
    .when(!frame, (el) => el.size_full()).when(Boolean(frame), (el) => el.w(frame.width).h(frame.height))
    .opacity(isHidden ? 0 : 1).transition("opacity", FADE));
}

export function strokePaths(lines, width, frame = null) {
  if (!lines.length) return [];
  let stroke = drawnIn(PathBuilder.stroke(width), frame);
  let heads = PathBuilder.fill();
  let hasHeads = false;
  for (const line of lines) {
    if (line.points) stroke = rounded(stroke, line.points);
    else {
      stroke = stroke.move_to(line.start[0], line.start[1]).cubic_bezier_to(line.end[0], line.end[1], line.c1[0], line.c1[1], line.c2[0], line.c2[1]);
      heads = heads.add_polygon(line.arrow, true);
      hasHeads = true;
    }
  }
  return hasHeads ? [stroke.build(), heads.build()] : [stroke.build()];
}

export function rounded(builder, points) {
  let path = builder.move_to(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i - 1];
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const into = Math.hypot(cx - px, cy - py);
    const out = Math.hypot(nx - cx, ny - cy);
    if (into < 0.5 || out < 0.5) continue;
    const r = Math.min(RADIUS, into / 2, out / 2);
    path = path.line_to(cx - ((cx - px) / into) * r, cy - ((cy - py) / into) * r).curve_to(cx + ((nx - cx) / out) * r, cy + ((ny - cy) / out) * r, cx, cy);
  }
  const last = points.at(-1);
  return path.line_to(last[0], last[1]);
}

export const ringRadius = (zoom) => Math.max(2.4, 3.2 * zoom);

export function ringPaths(lines, zoom, frame = null) {
  if (!lines.length) return [];
  const r = ringRadius(zoom);
  const circle = (builder, x, y) => builder.move_to(x + r, y).arc_to(r, r, 0, false, true, x - r, y).arc_to(r, r, 0, false, true, x + r, y).close();
  let ground = drawnIn(PathBuilder.fill(), frame);
  let edge = drawnIn(PathBuilder.stroke(1.2), frame);
  for (const line of lines) {
    for (const [x, y] of [line.points[0], line.points.at(-1)]) {
      ground = circle(ground, x, y);
      edge = circle(edge, x, y);
    }
  }
  return [ground.build(), edge.build()];
}
