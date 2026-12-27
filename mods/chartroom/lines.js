import { PathBuilder } from "gpui-kit";
import { MIN_ZOOM } from "./fit.js";
import { sliceClock, straight } from "./slices.js";

export const LINE_WIDTH = 1.2;

export const BUSY_LINES = 18;

export const LIT_LINE_WIDTH = 1.8;

export const NO_LINES = { strokes: [], rings: [] };

export const quietAlpha = (isBusy, isFocused) => (isBusy ? (isFocused ? "26" : "4a") : isFocused ? "60" : "b0");

export const FADE = { duration: 180, easing: "ease-out" };

export const DIVE_FADE = { duration: 300, easing: "ease-out" };

export const GLIDE = { duration: 220, easing: "ease-out" };

const RADIUS = 9;

export const thinned = (zoom) => Math.min(1, zoom / MIN_ZOOM);

export const frameOf = (laid) => (laid.lines ? { left: laid.left, width: laid.width - laid.left, height: laid.height } : null);

const shareOf = (part, whole) => `${Math.round((part / whole) * 1e6) / 1e4}%`;

function inShares(builder, { left, width, height }) {
  const across = (x) => shareOf(x - left, width);
  const down = (y) => shareOf(y, height);
  const shares = {
    move_to(x, y) {
      builder = builder.move_to(across(x), down(y));
      return shares;
    },
    line_to(x, y) {
      builder = builder.line_to(across(x), down(y));
      return shares;
    },
    curve_to(x, y, cx, cy) {
      builder = builder.curve_to(across(x), down(y), across(cx), down(cy));
      return shares;
    },
    build: () => builder.build(),
  };
  return shares;
}

const drawnIn = (builder, frame) => (frame ? inShares(builder, frame) : builder);

export const strokePaths = (...args) => straight(strokeSteps(...args));

export function* strokeSteps(lines, width, frame = null, scale = 1, sliceMs) {
  if (!lines.length) return [];
  const clock = sliceClock(sliceMs);
  let stroke = drawnIn(PathBuilder.stroke(width * scale), frame);
  let heads = PathBuilder.fill();
  let hasHeads = false;
  for (const line of lines) {
    if (clock.isDue()) {
      yield;
      clock.restart();
    }
    const { points } = line;
    if (points) stroke = rounded(stroke, points, RADIUS * scale);
    else {
      stroke = stroke.move_to(line.start[0], line.start[1]).cubic_bezier_to(line.end[0], line.end[1], line.c1[0], line.c1[1], line.c2[0], line.c2[1]);
      heads = heads.add_polygon(line.arrow, true);
      hasHeads = true;
    }
  }
  return hasHeads ? [stroke.build(), heads.build()] : [stroke.build()];
}

export function rounded(builder, points, radius = RADIUS) {
  let path = builder.move_to(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i - 1];
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const into = Math.hypot(cx - px, cy - py);
    const out = Math.hypot(nx - cx, ny - cy);
    if (into < 0.5 || out < 0.5) continue;
    const r = Math.min(radius, into / 2, out / 2);
    path = path.line_to(cx - ((cx - px) / into) * r, cy - ((cy - py) / into) * r).curve_to(cx + ((nx - cx) / out) * r, cy + ((ny - cy) / out) * r, cx, cy);
  }
  const last = points.at(-1);
  return path.line_to(last[0], last[1]);
}

export const ringRadius = (zoom) => Math.max(2.4, 3.2 * zoom) * thinned(zoom);

export function ringBoxes(lines, zoom, frame) {
  const border = LINE_WIDTH * thinned(zoom);
  const reach = ringRadius(zoom) + border / 2;
  const [width, height] = [shareOf(2 * reach, frame.width), shareOf(2 * reach, frame.height)];
  return lines.flatMap(({ points }) => [points[0], points.at(-1)]).map(([x, y]) => ({ left: shareOf(x - reach - frame.left, frame.width), top: shareOf(y - reach, frame.height), width, height, border }));
}
