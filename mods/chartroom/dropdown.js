import { v_flex } from "gpui-base";
import { stopPress } from "./ui-kit.js";

export function dropdownFrame(t, id, width) {
  return v_flex().id(id).role("list_box").w(width).mt(4).p(4).rounded(8).border_1().border_color(t.border)
    .bg(t.background).shadow_lg()
    .on_mouse_down("left", stopPress);
}
