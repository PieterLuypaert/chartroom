import { div } from "gpui-kit";
import { h_flex, Popup, v_flex } from "gpui-base";
import { stopPress, TYPE } from "./ui-kit.js";

const EDGE = 12;
const BUTTON = 28;
const STEP = 22;
const STEPS_GAP = 6;
const NOTE_ROOM = EDGE + BUTTON + 8;
const COLUMN = 236;
const TWO_COLUMNS = 380;
const IDLE = 0.4;

const floating = (t, el) => el.rounded(8).border_1().border_color(t.border).bg(t.background).shadow_md();

const keyCap = (t, key) => div().flex_none().h(16).min_w(16).px(4).flex().items_center().justify_center().rounded(4).border_1().border_color(t.border)
  .text_size(10.5).text_color(t.muted).child(key);

export function keysButton({ t, columns, size, onPress, onOpen }) {
  const isOpen = Boolean(columns);
  const button = floating(t, div()).id("all-keys").size(BUTTON).flex().items_center().justify_center().cursor_pointer()
    .text_size(TYPE.strong).font_medium().text_color(isOpen ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
    .tooltip("All keys (?)")
    .on_mouse_down("left", onPress)
    .on_click((_e, cx) => onOpen(true, cx))
    .child("?");
  return div().absolute().left(EDGE).bottom(EDGE)
    .child(Popup.new("keys-list", button).anchor("bottom_left").when(isOpen, (el) => el.content(keysList({ t, columns, size, onOpen }))));
}

export function stepButtons({ t, canGoBack, canGoForward, onPress, onGo }) {
  const button = (id, arrow, tip, works, by) => div().id(id).size(STEP).flex().items_center().justify_center().rounded(5).text_size(TYPE.strong)
    .text_color(works ? t.muted : t.dim).tooltip(tip)
    .when(works, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => onGo(by, cx)))
    .when(!works, (el) => el.opacity(IDLE))
    .child(arrow);
  return floating(t, h_flex()).id("steps").absolute().left(EDGE + BUTTON + STEPS_GAP).bottom(EDGE).h(BUTTON).px(2).gap(1).items_center().cursor_default()
    .on_mouse_down("left", onPress)
    .child(button("step-back", "←", "Back to where you were (b)", canGoBack, -1))
    .child(button("step-forward", "→", "Forward again (⇧B)", canGoForward, 1));
}

export const keysStrip = (children) => div().relative().flex_none().h(BUTTON + EDGE).children(children);

export function chartNote(t, words) {
  return h_flex().absolute().left(EDGE).right(EDGE).bottom(NOTE_ROOM).justify_center()
    .child(floating(t, div()).id("note").min_w(0).px(10).py(5).text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.foreground).child(words));
}

function keysList({ t, columns, size, onOpen }) {
  const width = Math.min(columns.length * COLUMN + 28, size.width - 2 * EDGE);
  const isRoomy = columns.length > 1 && width >= TWO_COLUMNS;
  const row = (one) => h_flex().flex_none().h(24).gap(10).items_center().when(!one.works, (el) => el.opacity(IDLE))
    .child(h_flex().flex_none().w(40).gap(3).items_center().children(one.keys.map((key) => keyCap(t, key))))
    .child(div().flex_1().min_w(0).truncate().text_size(TYPE.label).text_color(t.foreground).child(one.words));
  const group = (one) => v_flex().flex_none()
    .child(div().h(20).flex().items_center().text_size(TYPE.small).font_medium().text_color(t.muted).child(one.title))
    .children(one.keys.map(row));
  const column = (groups) => v_flex().when(isRoomy, (el) => el.flex_1().min_w(0)).gap(10).children(groups.map(group));
  return div().id("keys").w(width).max_h(size.height - 72).mb(8).px(14).pt(10).pb(8).rounded(10).border_1().border_color(t.border).bg(t.background).shadow_lg()
    .overflow_y_scrollbar()
    .on_mouse_down("left", stopPress)
    .on_mouse_down_out((_e, cx) => {
      cx.stop_propagation();
      onOpen(false, cx);
    })
    .child((isRoomy ? h_flex().items_start().gap(20) : v_flex().gap(10)).children(columns.map(column)));
}
