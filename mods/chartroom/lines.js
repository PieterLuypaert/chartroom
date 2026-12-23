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
  if (!built.has(laid)) built.set(laid, { strokes: strokePaths(lines, LINE_WIDTH), rings: laid.lines ? ringPaths(lines, zoom) : [] });
  return built.get(laid);
}

export const prebuildLines = (laid) => geometryOf(laid, laid.lines ?? laid.curves, laid.zoom ?? 1);

export function painted(paths, colors, id, isHidden) {
  return paths.map((path, index) => window.paint_path(path, Array.isArray(colors) ? colors[index] : colors).id(`${id}-${index}`).absolute().top(0).left(0).size_full()
    .opacity(isHidden ? 0 : 1).transition("opacity", FADE));
}

export function strokePaths(lines, width) {
  if (!lines.length) return [];
  let stroke = PathBuilder.stroke(width);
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

function rounded(builder, points) {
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

export function ringPaths(lines, zoom) {
  if (!lines.length) return [];
  const r = Math.max(2.4, 3.2 * zoom);
  const circle = (builder, x, y) => builder.move_to(x + r, y).arc_to(r, r, 0, false, true, x - r, y).arc_to(r, r, 0, false, true, x + r, y).close();
  let ground = PathBuilder.fill();
  let edge = PathBuilder.stroke(1.2);
  for (const line of lines) {
    for (const [x, y] of [line.points[0], line.points.at(-1)]) {
      ground = circle(ground, x, y);
      edge = circle(edge, x, y);
    }
  }
  return [ground.build(), edge.build()];
}
