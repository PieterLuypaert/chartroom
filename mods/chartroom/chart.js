import { div } from "gpui-kit";
import { LINE_WIDTH, BUSY_LINES, quietAlpha, FADE, frameOf, geometryOf, litGeometryOf, painted, strokePaths } from "./lines.js";
import { thin } from "./ui-kit.js";
import { elkCard, plainCard } from "./cards.js";

export function chartView({ t, laid, selected, hovered, lighted = new Set(), reading = new Set(), news = new Set(), impact = null, isInstant = false, onPick, onHover, levelKey, fade = FADE, isEntering, isLitEntering, isMoving }) {
  const drawn = laid.drawn ?? laid;
  const frame = laid.drawn ? frameOf(laid) : null;
  const lines = drawn.lines ?? drawn.curves;
  const touches = (line, id) => Boolean(id) && (line.from === id || line.to === id);
  const isLighted = (line) => lighted.has(line.from) && lighted.has(line.to);
  const lit = impact ? lines.filter((line) => impact.lines.has(line.key ?? `${line.from}>${line.to}`)) : lines.filter((line) => touches(line, selected) || isLighted(line));
  const isLit = new Set(lit);
  const hot = lines.filter((line) => !isLit.has(line) && touches(line, hovered));
  const zoom = laid.zoom ?? 1;
  const isElk = Boolean(laid.lines);
  const isFocused = Boolean(selected || hovered || lighted.size || impact);
  const all = geometryOf(drawn, lines, drawn.zoom ?? 1);
  const bright = litGeometryOf(drawn, lit, drawn.zoom ?? 1);
  const impactFor = (box) => {
    if (!impact) return {};
    const one = impact.cards.get(box.id) ?? null;
    return { impact: one, isSource: impact.sources.has(box.id), isDimmed: !impact.sources.has(box.id) && !one, chain: one && impact.chainOf ? impact.chainOf(one.ref) : null };
  };
  const card = (box) => (isElk ? elkCard : plainCard)(t, { ...box, isLighted: lighted.has(box.id), isRead: reading.has(box.id), hasNews: news.has(box.id), isInstant, ...impactFor(box) }, box.id === selected, onPick, onHover, zoom, laid.direction);
  const litKey = impact ? `impact-${[...impact.lines].sort().join("|")}` : `${selected}-${lighted.size}`;
  return div().id(`level-${levelKey}`).relative().when(isElk, (el) => el.w(laid.width)).when(!isElk, (el) => el.w_full()).h(laid.height)
    .opacity(isEntering ? 0 : 1).transition("opacity", fade)
    .children([
      ...(laid.bands ?? []).map((band) => div().absolute().left(band.x).top(band.y + 9 * zoom).w(band.w).h(1).bg(t.border)),
      ...painted(all.strokes, thin(t.dim, quietAlpha(lines.length > BUSY_LINES, isFocused)), "lines", isMoving, frame),
      ...painted(strokePaths(hot, LINE_WIDTH, drawn.frame), thin(t.accent, "90"), `hot-${hovered}`, false, frame),
      ...painted(bright.strokes, t.accent, `lit-${litKey}`, isLitEntering, frame),
      ...laid.cards.map(card),
      ...(isElk ? [...painted(all.rings, [t.chrome, t.dim], "ports", isMoving, frame), ...painted(bright.rings, [t.chrome, t.accent], `lit-ports-${litKey}`, isLitEntering, frame)] : []),
      ...(laid.bands ?? []).map((band) => div().absolute().left(band.x).top(band.y).px(6 * zoom).bg(t.chrome).rounded(4)
        .text_size(11 * zoom).font_medium().text_color(t.dim).child(`${band.label}  ${band.count}`)),
    ]);
}
