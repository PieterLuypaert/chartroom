import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { changesWords } from "./changes-model.js";
import { grouped } from "./find.js";
import { ICONS, iconOf, ROW_HEIGHT, thin, TYPE } from "./ui-kit.js";

const NARROW = 420;

export function changesButton(t, { count, isOn, width, onToggle }) {
  return h_flex().id("changes").flex_none().h(22).px(7).gap(5).items_center().rounded(5).text_size(TYPE.label)
    .bg(isOn ? thin(t.done, "22") : t.background).text_color(isOn ? t.done : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
    .tooltip(`${isOn ? "Hide" : "Show"} what is new since the last drawing (w)`)
    .on_click((_e, cx) => onToggle(cx))
    .child(div().size(6).flex_none().rounded(3).bg(isOn ? t.done : t.dim))
    .child(width < NARROW ? String(count) : changesWords(count));
}

export function changesSection(t, changes) {
  if (!changes) return [];
  if (!changes.isOn) return [folded(t, changes)];
  return [
    h_flex().px(8).pt(12).gap(8).items_center()
      .child(div().flex_none().font_semibold().child("What is new"))
      .child(div().flex_1().min_w(0).text_size(TYPE.small).line_height(TYPE.labelLine).text_color(t.done).child(changes.words))
      .child(div().id("changes-off").flex_none().size(22).flex().items_center().justify_center().rounded(6).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Hide what is new (w)")
        .on_click((_e, cx) => changes.onToggle(cx)).child(svg(`${ICONS}/x.svg`).size(13))),
    ...changes.rows.map((row) => changeRow(t, row, changes.onRow)),
    ...(changes.more ? [div().px(8).pt(2).text_size(TYPE.small).text_color(t.dim).child(`and ${grouped(changes.more)} more`)] : []),
  ];
}

const folded = (t, changes) => h_flex().id("changes-on").min_h(ROW_HEIGHT).flex_none().mt(8).px(8).gap(8).items_center().rounded(7)
  .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Show what is new (w)").on_click((_e, cx) => changes.onToggle(cx))
  .child(div().size(6).flex_none().rounded(3).bg(t.dim))
  .child(div().flex_1().min_w(0).truncate().text_size(TYPE.label).text_color(t.dim).child(`${changesWords(changes.count)} since the last drawing`))
  .child(div().flex_none().text_size(TYPE.label).text_color(t.muted).child("Show"));

const changeRow = (t, row, onRow) => h_flex().id(`change-${row.path}`).min_h(ROW_HEIGHT).flex_none().px(8).gap(8).items_center().rounded(7).tooltip(row.tip)
  .when(!row.isGone, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onRow(row, cx)))
  .child(svg(iconOf({ kind: "file" })).size(13).flex_none().text_color(row.isGone ? t.dim : t.muted))
  .child(div().flex_none().max_w(170).truncate().text_color(row.isGone ? t.dim : t.foreground).child(row.label))
  .child(div().flex_1().min_w(0).truncate().text_size(TYPE.label).text_color(t.dim).child(row.where))
  .child(div().flex_none().text_size(TYPE.small).text_color(row.isGone ? t.dim : t.done).child(row.words));
