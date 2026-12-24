import { div } from "gpui-kit";
import { LABEL_PAD, LABEL_SIZE, labelWords, RULE_AT } from "./band-labels.js";
import { LINE_WIDTH, BUSY_LINES, quietAlpha, FADE, frameOf, geometryOf, litGeometryOf, painted, strokePaths, thinned } from "./lines.js";
import { thin } from "./ui-kit.js";
import { elkCard, plainCard } from "./cards.js";

const touches = (line, id) => Boolean(id) && (line.from === id || line.to === id);

export const litOn = (lines, { selected, lighted, impact }) =>
  (impact ? lines.filter((line) => impact.lines.has(line.key ?? `${line.from}>${line.to}`)) : lines.filter((line) => touches(line, selected) || (lighted.has(line.from) && lighted.has(line.to))));

export function impactFor(box, impact) {
  if (!impact) return {};
  const one = impact.cards.get(box.id) ?? null;
  const isSource = impact.sources.has(box.id);
  return { impact: one, isSource, isUsedBy: impact.isUsedBy, isDimmed: !isSource && !one, chain: one && impact.chainOf ? impact.chainOf(one.ref) : null };
}

export function chartView({ t, laid, selected, hovered, lighted = new Set(), reading = new Set(), news = new Set(), changes = null, impact = null, isInstant = false, onPick, onHover, levelKey, fade = FADE, isEntering, isLitEntering, isMoving }) {
  const drawn = laid.drawn ?? laid;
  const frame = laid.drawn ? frameOf(laid) : null;
  const lines = drawn.lines ?? drawn.curves;
  const lit = litOn(lines, { selected, lighted, impact });
  const isLit = new Set(lit);
  const hot = lines.filter((line) => !isLit.has(line) && touches(line, hovered));
  const zoom = laid.zoom ?? 1;
  const isElk = Boolean(laid.lines);
  const isFocused = Boolean(selected || hovered || lighted.size || impact);
  const all = geometryOf(drawn, lines, drawn.zoom ?? 1);
  const bright = litGeometryOf(drawn, lit, drawn.zoom ?? 1);
  const card = (box) => (isElk ? elkCard : plainCard)(t, { ...box, isLighted: lighted.has(box.id), isRead: reading.has(box.id), hasNews: news.has(box.id), change: changes?.get(box.id) ?? null, isInstant, ...impactFor(box, impact) }, box.id === selected, onPick, onHover, zoom, laid.direction);
  const litKey = impact ? `impact-${[...impact.lines].sort().join("|")}` : `${selected}-${lighted.size}`;
  const labels = (color) => (laid.bands ?? []).map((band) => div().absolute().left(band.labelX).top(band.y).px(LABEL_PAD * zoom).rounded(4)
    .text_size(LABEL_SIZE * zoom).font_medium().text_color(color).child(labelWords(band)));
  return div().id(`level-${levelKey}`).relative().when(isElk, (el) => el.w(laid.width)).when(!isElk, (el) => el.w_full()).h(laid.height)
    .opacity(isEntering ? 0 : 1).transition("opacity", fade)
    .children([
      ...(laid.bands ?? []).map((band) => div().absolute().left(band.x).top(band.y + RULE_AT * zoom).w(band.w).h(1).bg(t.border)),
      ...labels(t.chrome).map((ground) => ground.bg(t.chrome)),
      ...painted(all.strokes, thin(t.dim, quietAlpha(lines.length > BUSY_LINES, isFocused)), "lines", isMoving, frame),
      ...painted(strokePaths(hot, LINE_WIDTH, drawn.frame, thinned(drawn.zoom ?? 1)), thin(t.accent, "90"), `hot-${hovered}`, false, frame),
      ...painted(bright.strokes, t.accent, `lit-${litKey}`, isLitEntering, frame),
      ...laid.cards.map(card),
      ...(isElk ? [...painted(all.rings, [t.chrome, t.dim], "ports", isMoving, frame), ...painted(bright.rings, [t.chrome, t.accent], `lit-ports-${litKey}`, isLitEntering, frame)] : []),
      ...labels(t.dim),
    ]);
}
