import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { stopPress } from "./ui-kit.js";

export const NO_ROW = -1;

export const cursorAfter = (key, cursor, count) => (key === "down" ? (cursor + 1) % count : (cursor > 0 ? cursor : count) - 1);

export function dropdownFrame(t, id, width) {
  return v_flex().id(id).role("list_box").w(width).mt(4).p(4).rounded(8).border_1().border_color(t.border)
    .bg(t.background).shadow_lg()
    .on_mouse_down("left", stopPress);
}

export function waysList({ t, id, ways, leadOf, cursor, list, onOpen, onPick, onKey }) {
  const row = (way, index) => h_flex().id(`${id}-${way.id}`).h(40).flex_none().px(8).gap(10).items_center().rounded(6).cursor_pointer()
    .role("list_box_option").when(index === cursor, (el) => el.bg(t.selected).aria_active_descendant()).hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onPick(way.id, cx))
    .child(div().w(14).flex_none().flex().justify_center().text_color(t.muted).child(leadOf(way)))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(div().truncate().text_size(12).text_color(t.foreground).child(way.label))
      .child(div().truncate().text_size(11).text_color(t.dim).child(way.about)))
    .child(div().flex_none().px(5).rounded(4).border_1().border_color(t.border).text_size(10.5).text_color(t.muted).child(way.key));
  return dropdownFrame(t, `${id}s-menu`, 260).track_focus(list)
    .on_key_down((e, cx) => onKey(e, cx))
    .on_mouse_down_out((_e, cx) => {
      cx.stop_propagation();
      onOpen(false, cx);
    })
    .children(ways.map(row));
}
