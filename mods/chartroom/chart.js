import { div } from "gpui-kit";
import { LABEL_PAD, LABEL_SIZE, labelWords, RULE_AT } from "./band-labels.js";
import { BUSY_LINES, quietAlpha, FADE, frameOf, NO_LINES } from "./lines.js";
import { thin } from "./ui-kit.js";
import { elkCard, plainCard } from "./cards.js";

const MOST_WORDY = 150;
const MOST_NAMED = 250;

const touches = (line, id) => Boolean(id) && (line.from === id || line.to === id);

export const litOn = (lines, { selected, lighted, impact }) =>
  (impact ? lines.filter((line) => impact.lines.has(line.key ?? `${line.from}>${line.to}`)) : lines.filter((line) => touches(line, selected) || (lighted.has(line.from) && lighted.has(line.to))));

export function impactFor(box, impact) {
  if (!impact) return {};
  const one = impact.cards.get(box.id) ?? null;
  const isSource = impact.sources.has(box.id);
  return { impact: one, isSource, isUsedBy: impact.isUsedBy, isDimmed: !isSource && !one, chain: one && impact.chainOf ? impact.chainOf(one.ref) : null };
}

const opacityOf = (color, alpha) => (thin(color, alpha) === color ? 1 : Number.parseInt(alpha, 16) / 255);

function placed(views, id, opacity, frame) {
  if (!views.length) return [];
  return [div().id(id).absolute().top(0).left(frame?.left ?? 0).when(!frame, (el) => el.size_full()).when(Boolean(frame), (el) => el.w(frame.width).h(frame.height))
    .opacity(opacity).transition("opacity", FADE).children(views)];
}

export function chartView({ t, laid, selected, hovered, lighted = new Set(), reading = new Set(), news = new Set(), changes = null, impact = null, isInstant = false, onPick, onHover, levelKey, fade = FADE, isEntering, isLitEntering, isMoving, linesFor = () => NO_LINES }) {
  const frame = frameOf(laid);
  const lines = laid.lines ?? laid.curves;
  const lit = litOn(lines, { selected, lighted, impact });
  const isLit = new Set(lit);
  const hot = lines.filter((line) => !isLit.has(line) && touches(line, hovered));
  const zoom = laid.zoom ?? 1;
  const isElk = Boolean(laid.lines);
  const isFocused = Boolean(selected || hovered || lighted.size || impact);
  const all = linesFor("all", lines);
  const bright = linesFor("lit", lit);
  const isBare = laid.cards.length > MOST_WORDY;
  const isBlank = laid.cards.length > MOST_NAMED;
  const card = (box) => (isElk ? elkCard : plainCard)(t, { ...box, isLighted: lighted.has(box.id), isRead: reading.has(box.id), hasNews: news.has(box.id), change: changes?.get(box.id) ?? null, isInstant: isInstant || isBlank, isBare, isBlank, ...impactFor(box, impact) }, box.id === selected, onPick, onHover, zoom, laid.direction);
  const litKey = impact ? `impact-${[...impact.lines].sort().join("|")}` : `${selected}-${lighted.size}`;
  const labels = (color) => (laid.bands ?? []).map((band) => div().absolute().left(band.labelX).top(band.y).px(LABEL_PAD * zoom).rounded(4)
    .text_size(LABEL_SIZE * zoom).font_medium().text_color(color).child(labelWords(band)));
  return div().id(`level-${levelKey}`).relative().when(isElk, (el) => el.w(laid.width)).when(!isElk, (el) => el.w_full()).h(laid.height)
    .opacity(isEntering ? 0 : 1).transition("opacity", fade)
    .children([
      ...(laid.bands ?? []).map((band) => div().absolute().left(band.x).top(band.y + RULE_AT * zoom).w(band.w).h(1).bg(t.border)),
      ...labels(t.chrome).map((ground) => ground.bg(t.chrome)),
      ...placed(all.strokes, "lines", isMoving ? 0 : opacityOf(t.dim, quietAlpha(lines.length > BUSY_LINES, isFocused)), frame),
      ...placed(linesFor("hot", hot).strokes, `hot-${hovered}`, opacityOf(t.accent, "90"), frame),
      ...placed(bright.strokes, `lit-${litKey}`, isLitEntering ? 0 : 1, frame),
      ...laid.cards.map(card),
      ...placed(all.rings, "ports", isMoving ? 0 : 1, frame),
      ...placed(bright.rings, `lit-ports-${litKey}`, isLitEntering ? 0 : 1, frame),
      ...labels(t.dim),
    ]);
}
