import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { NAME } from "./card-names.js";
import { kindOf, plural, chainWords, thin, iconOf, ICONS } from "./ui-kit.js";
import { piecesOf, wideLettersIn } from "./letters.js";
import { GLIDE } from "./lines.js";

function subline(card) {
  if (card.kind === "file") {
    const folder = card.path.split("/").slice(-3, -1).join("/");
    return [folder, card.routes.length ? plural(card.routes.length, "endpoint") : ""].filter(Boolean).join(" · ");
  }
  const files = card.stats?.files;
  return files ? `${kindOf(card).word} · ${plural(files, "file")}` : kindOf(card).word;
}

const LETTER_SHARE = 0.53;
const lettersIn = (words) => words.length + wideLettersIn(words) * (1 / LETTER_SHARE - 1);

function twoLines(words, width, size) {
  const max = Math.max(8, Math.floor(width / (size * LETTER_SHARE)));
  const rest = piecesOf(words || "");
  const joined = (line, { piece, before }) => (line ? line + before : "") + piece;
  let first = "";
  while (rest.length && (!first || lettersIn(joined(first, rest[0])) <= max)) first = joined(first, rest.shift());
  return [first, rest.reduce(joined, "")].filter(Boolean);
}

const wrapped = new WeakMap();

function aboutLines(box, zoom) {
  const card = box.card ?? box;
  const words = box.summary || subline(box);
  const width = Math.round(box.w / zoom);
  const known = wrapped.get(card);
  if (known?.words === words && known.width === width) return known.lines;
  const lines = twoLines(words, width - 52, 11.8);
  wrapped.set(card, { words, width, lines });
  return lines;
}

function tipOf(box) {
  const words = box.chain?.length > 1 ? chainWords(box.chain) : box.summary;
  return (box.isCut || box.isBlank) && words ? `${box.label}: ${words}` : words || box.label;
}

function framed(el, t, box, isSelected, onPick, onHover, zoom = 1) {
  return el.id(`card-${box.id}`).absolute().left(box.x).top(box.y).w(box.w).h(box.h)
    .when(!box.isInstant, (card) => card.transition("left", GLIDE).transition("top", GLIDE).transition("width", GLIDE))
    .border_1().border_color(isSelected || box.isLighted || box.isSource || box.impact ? t.accent : t.border).cursor_pointer().hover((s) => s.bg(t.hover))
    .when(Boolean(box.isSource), (card) => card.border_2())
    .when(Boolean(box.isDimmed), (card) => card.opacity(DIMMED))
    .tooltip(tipOf(box))
    .on_hover((isHovered, cx) => onHover?.(box.id, isHovered, cx))
    .on_click((event, cx) => onPick(box, event.click_count >= 2, cx));
}

export const DIMMED = 0.35;

function askMarks(t, box, radius, zoom = 1) {
  return [
    ...(box.isRead ? [div().id(`reading-${box.id}`).absolute().top(-1).left(-1).w(box.w).h(box.h).rounded(radius).border_1().border_color(t.accent).bg(thin(t.accent, "2b"))
      .loop("opacity", { from: 0.25, to: 1, period: 2200 })] : []),
    ...(box.hasNews ? [div().id(`news-${box.id}`).absolute().top(-4 * zoom).right(-4 * zoom).size(9 * zoom).rounded_full().bg(t.accent)] : []),
  ];
}

const STEP_TINTS = ["40", "26", "14"];

const impactTint = (t, box) => (box.impact ? thin(t.accent, STEP_TINTS[Math.min(box.impact.steps, STEP_TINTS.length) - 1]) : null);

function impactMark(t, box, size, zoom, isRound = false) {
  return div().size(size).flex_none().rounded(isRound ? size / 2 : 5 * zoom).bg(t.accent).flex().items_center().justify_center()
    .when(Boolean(box.isSource), (el) => el.child(svg(iconOf(box)).size(size * 0.6).text_color(t.background)))
    .when(!box.isSource, (el) => el.text_size(size * 0.62).font_bold().text_color(t.background).child(String(box.impact.steps)));
}

function impactWords(box) {
  if (box.isSource) return "source";
  const { files } = box.impact;
  const total = box.kind === "file" ? 0 : box.stats?.files ?? 0;
  const reached = box.isUsedBy ? "affected" : "used";
  if (!files || box.kind === "file") return reached;
  return `${total ? `${files} of ${plural(total, "file")}` : plural(files, "file")} ${reached}`;
}

export const chevron = (t, size) => svg(`${ICONS}/chevron-right.svg`).size(size).flex_none().text_color(t.dim);

export const isPill = (box) => !box.isInside || box.kind === "external";

export const isMarkedBox = (box) => Boolean(box.isSource || box.impact);

export const leadColor = (t, box) => (isMarkedBox(box) ? t.accent : box.change && !isPill(box) ? t.done : null);

export const groundOf = (t, box, isSelected) => (isSelected ? t.selected : impactTint(t, box) ?? (box.isLighted ? thin(t.accent, "1c") : isPill(box) ? t.chrome : t.background));

const isLongNamed = (box) => box.names?.length > 1;

export function wordsOn(box, direction, zoom) {
  const isTall = direction === "RIGHT";
  const route = box.kind === "file" && isTall ? box.routes?.[0] ?? null : null;
  if (isTall && isLongNamed(box)) {
    if (isMarkedBox(box)) return { isTall, route: null, lines: [impactWords(box)] };
    if (box.change) return { isTall, route: null, lines: [box.change] };
    return { isTall, route, lines: route ? [] : [box.summary || subline(box)] };
  }
  if (box.change && !isMarkedBox(box)) return { isTall, route, lines: isTall && !route ? [box.change, box.summary || subline(box)] : [box.change] };
  const about = isTall ? aboutLines(box, zoom).slice(0, route ? 1 : 2) : [subline(box)];
  return { isTall, route, lines: isMarkedBox(box) ? [impactWords(box), ...about].slice(0, Math.max(1, about.length)) : about };
}

const nameLines = (box, { size, line }, zoom, look) => v_flex().flex_1().min_w(0)
  .children(box.names.map((words) => look(div().min_w(0).truncate().text_size(size * zoom).line_height(`${line * zoom}px`)).child(words)));

const BARE = { isTall: false, route: null, lines: [] };

const hasArrow = (box) => box.isOpenable && !box.isBare;

export function elkCard(t, box, isSelected, onPick, onHover, zoom, direction) {
  const ground = groundOf(t, box, isSelected);
  if (box.isBlank) return framed(div(), t, box, isSelected, onPick, onHover, zoom).rounded(isPill(box) ? box.h / 2 : 9 * zoom).bg(ground).children(askMarks(t, box, 9 * zoom, zoom));
  const isMarked = isMarkedBox(box);
  if (isPill(box)) {
    return framed(h_flex(), t, box, isSelected, onPick, onHover, zoom).rounded(box.h / 2).bg(ground).pl(13 * zoom).pr(11 * zoom).gap(7 * zoom).items_center()
      .children(askMarks(t, box, box.h / 2, zoom))
      .child(isMarked ? impactMark(t, box, 15 * zoom, zoom, true) : svg(iconOf(box)).size(13 * zoom).flex_none().text_color(t.muted))
      .child(isLongNamed(box) ? nameLines(box, NAME.slim, zoom, (el) => el.text_color(t.muted)) : div().flex_1().min_w(0).truncate().text_size(NAME.slim.size * zoom).text_color(t.muted).child(box.label))
      .when(hasArrow(box), (el) => el.child(chevron(t, 11 * zoom)));
  }
  const { isTall, route, lines } = box.isBare ? BARE : wordsOn(box, direction, zoom);
  const name = isLongNamed(box)
    ? h_flex().min_w(0).gap(8 * zoom).items_start().child(nameLines(box, NAME.inside, zoom, (el) => el.font_semibold().text_color(t.foreground)))
      .when(hasArrow(box), (el) => el.child(div().flex_none().h(NAME.inside.line * zoom).flex().items_center().child(chevron(t, 12 * zoom))))
    : h_flex().min_w(0).gap(8 * zoom).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(NAME.inside.size * zoom).font_semibold().text_color(t.foreground).child(box.label))
      .when(hasArrow(box), (el) => el.child(chevron(t, 12 * zoom)));
  const first = leadColor(t, box);
  const words = lines.map((line, index) => div().min_w(0).truncate().text_size((isTall ? 11.8 : 11) * zoom)
    .text_color(first && index === 0 ? first : isTall ? t.muted : t.dim).when(Boolean(first) && index === 0, (el) => el.font_medium()).child(line));
  const lead = isMarked ? impactMark(t, box, 20 * zoom, zoom)
    : div().size(20 * zoom).flex_none().rounded(5 * zoom).bg(t.raised).flex().items_center().justify_center().child(svg(iconOf(box)).size(12 * zoom).text_color(t.muted));
  return framed(h_flex(), t, box, isSelected, onPick, onHover, zoom).rounded(9 * zoom).bg(ground).pl(14 * zoom).pr(11 * zoom).gap(8 * zoom).items_center()
    .children(askMarks(t, box, 9 * zoom, zoom))
    .child(lead)
    .child(v_flex().flex_1().min_w(0).gap(4 * zoom).justify_center().child(name).children(words)
      .when(Boolean(route), (el) => el.child(routeChip(t, route, box.routes.length - 1, zoom))));
}

export function routeChip(t, route, more, zoom) {
  return h_flex().min_w(0).gap(6 * zoom).items_center()
    .child(div().flex_none().px(4 * zoom).rounded(3).bg(thin(t.accent, "26")).text_size(9.5 * zoom).font_semibold().text_color(t.accent).child(route.m))
    .child(div().min_w(0).truncate().font_family("JetBrains Mono").text_size(10.5 * zoom).text_color(t.muted).child(route.p))
    .when(more > 0, (el) => el.child(div().flex_none().text_size(10.5 * zoom).text_color(t.dim).child(`+${more}`)));
}

export function plainCard(t, box, isSelected, onPick, onHover) {
  const isInside = box.isInside;
  const ground = isSelected ? t.selected : impactTint(t, box) ?? (isInside ? t.background : t.chrome);
  if (box.isBlank) return framed(div(), t, box, isSelected, onPick, onHover).rounded(8).bg(ground).children(askMarks(t, box, 8));
  const isMarked = isMarkedBox(box);
  const name = h_flex().min_w(0).gap(6).items_center()
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(isInside ? t.foreground : t.muted).child(box.label))
    .when(hasArrow(box), (el) => el.child(chevron(t, 12)));
  const first = leadColor(t, box);
  const second = div().min_w(0).truncate().text_size(11).text_color(first ?? t.dim).child(isMarked ? impactWords(box) : first ? box.change : subline(box));
  const lead = isMarked ? impactMark(t, box, 16, 1)
    : div().size(16).flex_none().flex().items_center().justify_center().child(svg(iconOf(box)).size(13).text_color(isInside ? t.muted : t.dim));
  return framed(h_flex(), t, box, isSelected, onPick, onHover).pl(13).pr(10).gap(6).items_center().rounded(8)
    .bg(ground)
    .children(askMarks(t, box, 8))
    .child(lead)
    .child(v_flex().flex_1().min_w(0).gap(2).justify_center().child(name).when(!box.isBare, (el) => el.child(second)));
}
