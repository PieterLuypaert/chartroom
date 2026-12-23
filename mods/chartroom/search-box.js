import { div, svg } from "gpui-kit";
import { h_flex, Input, Popup, Scrollbar, v_flex, v_virtual_list } from "gpui-base";
import { ICONS, stopPress, kindOf, iconOf, TYPE } from "./ui-kit.js";
import { routeChip } from "./cards.js";
import { dropdownFrame } from "./dropdown.js";

const FOUND_ROW = 40;

const FOUND_SHOWN = 10;

// A text field's Up/Down binding takes the key before on_key_down; at the same depth the binding added last wins.
const SEARCH_CONTEXT = "ChartroomSearch";

export const SEARCH_KEYS = [
  { keystroke: "up", action: "chartroom_found_up", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "down", action: "chartroom_found_down", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "escape", action: "chartroom_search_close", context: `${SEARCH_CONTEXT} > Input` },
];

export function searchBox({ t, field, isOpen, query, found, cursor, width, scroll, isAtRight = false, onOpen, onPick, onMove, onClose }) {
  const box = h_flex().id("search-box").key_context(SEARCH_CONTEXT).size_full().px(7).gap(6).items_center()
    .rounded(6).border_1().overflow_hidden().text_size(11.5)
    .on_mouse_down("left", stopPress)
    .child(svg(`${ICONS}/search.svg`).size(13).flex_none().text_color(t.muted));
  const popup = (trigger) => Popup.new("search", trigger).w(isOpen ? 320 : 220).flex_shrink(isOpen && isAtRight ? 0 : 8).min_w(28).h(24);
  if (!isOpen) {
    return popup(box.border_color(t.border).text_color(t.muted).cursor_pointer().role("button")
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Search the chart (/)")
      .on_click((_e, cx) => onOpen(cx))
      .child(div().flex_1().min_w(0).truncate().child("Search"))
      .child(div().flex_none().h(16).px(4).flex().items_center().rounded(4).border_1().border_color(t.border).text_size(10.5).text_color(t.dim).child("/")));
  }
  const withField = box.border_color(t.accent).cursor_text().role("combo_box")
    .on_action("chartroom_found_up", (_e, cx) => onMove(-1, cx))
    .on_action("chartroom_found_down", (_e, cx) => onMove(1, cx))
    .on_action("chartroom_search_close", (_e, cx) => onClose(cx))
    .child(div().flex_1().min_w(0).h_full().flex().items_center().child(Input.new(field).h_full().text_size(12).text_color(t.foreground)));
  return popup(withField).anchor(isAtRight ? "top_right" : "top_left").content(foundList({ t, query, found, cursor, width, scroll, onPick }));
}

function foundList({ t, query, found, cursor, width, scroll, onPick }) {
  const frame = dropdownFrame(t, "found", width);
  if (found.length === 0) {
    const words = query.trim() ? "Nothing on the chart matches." : "A part's or file's name, a folder or file path, or a route such as GET /orders.";
    return frame.child(div().px(8).py(6).text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.dim).child(words));
  }
  const row = (one, index) => h_flex().id(`found-${index}`).w_full().h(FOUND_ROW).flex_none().px(8).gap(10).items_center().rounded(6).cursor_pointer()
    .role("list_box_option").when(index === cursor, (el) => el.bg(t.selected).aria_active_descendant()).hover((s) => s.bg(t.hover))
    .child(svg(iconOf({ kind: one.kind === "endpoint" ? "file" : one.kind })).size(14).flex_none().text_color(t.muted))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(h_flex().min_w(0).gap(8).items_center()
        .child(div().flex_shrink_1().min_w(0).truncate().text_size(TYPE.label).text_color(t.foreground).child(one.label))
        .when(Boolean(one.route), (el) => el.child(div().flex_shrink_1().min_w(0).max_w(200).child(routeChip(t, one.route, 0, 1))))
        .child(div().flex_1())
        .child(div().flex_none().text_size(TYPE.small).text_color(t.dim).child(one.kind === "endpoint" ? "endpoint" : kindOf(one).word)))
      .child(div().min_w(0).truncate().text_size(TYPE.small).text_color(t.dim).child(one.where)));
  // A virtual list reports a row's click for the list, by the row's key.
  const rows = v_virtual_list("found-rows", found.length, FOUND_ROW, (index) => `${index} ${found[index].ref}`,
    (range) => found.slice(range.start, range.end).map((one, offset) => row(one, range.start + offset)))
    .size_full().track_scroll(scroll)
    .on_item_click((key, cx) => onPick(found[Number(key.slice(0, key.indexOf(" ")))], cx));
  return frame.child(v_flex().relative().h(Math.min(found.length, FOUND_SHOWN) * FOUND_ROW)
    .child(rows)
    .child(Scrollbar.vertical("found-rows").absolute().inset_0()));
}
