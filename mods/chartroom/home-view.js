import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { filesWords, leftWords, isUnfinished, shareOf } from "./drawing-model.js";
import { agoWords, CHOOSE, columnsFor, shortened } from "./home-model.js";
import { shortFolder } from "./projects.js";
import { ICONS, stopPress, TYPE } from "./ui-kit.js";

const WIDEST = 860;
const NARROW = 480;
const LETTER = 6.4;
const SUMMARY_LINES = 3;
const SUMMARY_LINE = 17;

const chip = (t, words) => div().flex_none().px(6).rounded(5).border_1().border_color(t.border).text_size(10.5).line_height("16px").text_color(t.muted).child(words);
const icon = (t, name) => svg(`${ICONS}/${name}.svg`).size(15).flex_none().text_color(t.muted);
const spinner = (t) => svg(`${ICONS}/spinner.svg`).size(13).flex_none().text_color(t.muted).spin(900);

export function homeRoom({ width }) {
  const isNarrow = width < NARROW;
  const side = isNarrow ? 16 : 24;
  const inner = Math.max(0, Math.min(WIDEST, width - 2 * side));
  const columns = columnsFor(inner);
  const gap = columns > 1 ? 10 : 8;
  return { isNarrow, side, columns, gap, card: (inner - gap * (columns - 1)) / columns };
}

const part = (el) => el.w_full().max_w(WIDEST).flex_none();
const title = (t, words) => part(div()).pb(8).text_size(TYPE.small).line_height("16px").font_medium().text_color(t.dim).child(words);

function head(t, room, { title: name, words, error }) {
  return part(v_flex()).gap(3).pb(room.isNarrow ? 18 : 22)
    .child(div().text_size(room.isNarrow ? 18 : 22).line_height(room.isNarrow ? "24px" : "28px").font_semibold().text_color(t.foreground).child(name))
    .child(div().text_size(13).line_height("19px").text_color(t.muted).child(words))
    .when(Boolean(error), (el) => el.child(div().text_size(13).line_height("19px").text_color(t.blocked).child(error)));
}

function chips(t, one, isOpening) {
  return [
    ...(one.on ? [chip(t, one.on)] : []),
    ...(one.isHere ? [chip(t, "This space")] : []),
    ...(isOpening ? [spinner(t)] : []),
  ];
}

function footer(t, room, one, folder) {
  const line = (left, right, color = t.dim) => h_flex().gap(8).text_size(TYPE.small).line_height("16px").text_color(t.dim)
    .child(div().flex_1().min_w(0).truncate().child(left)).when(Boolean(right), (el) => el.child(div().flex_none().text_color(color).child(right)));
  if (one.isDrawing) {
    const share = Math.round(shareOf(one.progress) * 100);
    return v_flex().gap(6).pt(room.columns > 1 ? 0 : 4)
      .child(div().h(4).w_full().rounded_full().bg(t.border).overflow_hidden().child(div().h_full().w(`${share}%`).rounded_full().bg(t.accent)))
      .child(line(`Drawing, ${share}%`, leftWords(one.progress)));
  }
  const drawn = agoWords(one.drawnAt);
  const left = one.isTwin || one.files === null ? folder : filesWords(one.files);
  return one.error ? line(left, "Not reached", t.blocked) : line(left, drawn && `drawn ${drawn}`);
}

function card({ t, room, one, isAt, isOpening, folder, onOpen }) {
  const isRoomy = room.columns > 1;
  const words = one.summary || folder;
  const summary = div().text_size(TYPE.label).line_height(`${SUMMARY_LINE}px`).text_color(t.muted);
  return v_flex().id(`home-${one.id}`).flex_1().min_w(0).gap(isRoomy ? 6 : 4).px(isRoomy ? 14 : 12).py(isRoomy ? 12 : 10).when(isRoomy, (el) => el.min_h(132))
    .rounded(12).border_1().border_color(isAt ? t.accent : t.border).bg(t.background).hover((s) => s.bg(t.hover)).cursor_pointer().tooltip(one.error ?? folder)
    .on_click((_e, cx) => onOpen(one, cx))
    .child(h_flex().gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(13.5).line_height("20px").font_semibold().text_color(t.foreground).child(one.label)).children(chips(t, one, isOpening)))
    .child(isRoomy ? summary.flex_none().max_h(SUMMARY_LINE * SUMMARY_LINES).overflow_hidden().child(shortened(words, Math.floor((room.card - 30) / LETTER), SUMMARY_LINES)) : summary.truncate().child(words))
    .when(isRoomy, (el) => el.child(div().flex_1()))
    .child(footer(t, room, one, folder));
}

function cardRows(room, cards) {
  const rows = [];
  for (let start = 0; start < cards.length; start += room.columns) {
    const row = Array.from({ length: room.columns }, (_, index) => h_flex().flex_1().min_w(0).items_stretch().children(cards.slice(start + index, start + index + 1)));
    rows.push(part(h_flex()).items_stretch().gap(room.gap).pb(start + room.columns < cards.length ? room.gap : room.isNarrow ? 18 : 22).children(row));
  }
  return rows;
}

function framed(t, rows) {
  return rows.map((row, index) => part(div()).px(4).bg(t.background).border_color(t.border).border_l(1).border_r(1)
    .when(index === 0, (el) => el.border_t(1).rounded_t(12).pt(4)).when(index === rows.length - 1, (el) => el.border_b(1).rounded_b(12).pb(4))
    .child(row));
}

const line = (t, id, isAt) => h_flex().id(id).w_full().h(44).px(12).gap(10).items_center().rounded(8).cursor_pointer().when(isAt, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover));

function projectRow({ t, one, isAt, isOpening, folder, onOpen, onDraw }) {
  const draw = () => div().id(`home-draw-${one.id}`).flex_none().h(26).px(10).flex().items_center().rounded(7).text_size(11.5)
    .when(isAt, (el) => el.bg(t.solid).text_color(t.solid_foreground)).when(!isAt, (el) => el.border_1().border_color(t.border).text_color(t.foreground).hover((s) => s.bg(t.hover)))
    .tooltip("Your Claude starts drawing").on_mouse_down("left", stopPress).on_click((_e, cx) => onDraw(one, cx)).child(isUnfinished(one.progress) ? "Go on" : "Draw");
  return line(t, `home-${one.id}`, isAt).on_click((_e, cx) => onOpen(one, cx))
    .child(icon(t, "folder"))
    .child(v_flex().flex_1().min_w(0)
      .child(h_flex().gap(6).items_center().child(div().flex_shrink_1().min_w(0).truncate().text_size(12.5).line_height("17px").text_color(t.foreground).child(one.label)).children(chips(t, one, isOpening)))
      .child(div().truncate().text_size(TYPE.small).line_height("15px").text_color(one.error ? t.blocked : t.dim).child(one.error ?? folder)))
    .when(!one.on, (el) => el.child(draw()));
}

export function homeScreen({ t, size, home, at, error, opening, homeFolder, scroll, onOpen, onDraw, onChoose }) {
  const room = homeRoom(size);
  const { charts, others, isPending, isPendingHere } = home;
  const isLooking = isPending && !charts.length;
  const shown = (one) => ({ t, one, isAt: one.id === at, isOpening: one.id === opening, folder: shortFolder(one.folder, one.on ? null : homeFolder), onOpen });
  const choose = line(t, "home-choose", at === CHOOSE).on_click((_e, cx) => onChoose(cx))
    .child(icon(t, "folder-plus")).child(div().flex_1().text_size(12.5).text_color(t.muted).child("Choose a folder…"));
  const words = isLooking ? ["Your charts", "Looking for your charts…"]
    : charts.length ? ["Your charts", "Pick up where you were, or draw a new one."]
      : ["Welcome aboard", "Pick a project, and your Claude draws a chart of it. It then shows up here."];
  return v_flex().id("home").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(scroll).items_center().px(room.side).pt(room.isNarrow ? 18 : 26).pb(12)
    .child(head(t, room, { title: words[0], words: words[1], error }))
    .when(charts.length > 0, (el) => el.child(title(t, "Latest charts")).children(cardRows(room, charts.map((one) => card({ ...shown(one), room })))))
    .when(!isLooking || !isPendingHere, (el) => el.child(title(t, !charts.length ? "Your projects" : others.length ? "No chart yet" : "Another project"))
      .children(framed(t, [...others.map((one) => projectRow({ ...shown(one), onDraw })), choose])));
}
