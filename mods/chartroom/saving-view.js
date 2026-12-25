import { div, svg } from "gpui-kit";
import { h_flex, Popup } from "gpui-base";
import { askStrip } from "./drawing.js";
import { waysList } from "./dropdown.js";
import { saveIcon } from "./save-icon.js";
import { ICONS } from "./ui-kit.js";

export const SAVE_WAYS = [
  { id: "picture", label: "Save as a picture", about: "This level, as an SVG and a PNG", key: "c" },
  { id: "page", label: "Save as a web page…", about: "The whole chart, to click through", key: "⇧C" },
];

export function saveMenu({ t, isOpen, cursor, list, onOpen, onPick, onKey }) {
  const trigger = div().id("save-ways").flex_none().h(22).px(2).flex().items_center().rounded(5)
    .text_color(isOpen ? t.foreground : t.muted).when(isOpen, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover).text_color(t.foreground))
    .role("combo_box").cursor_pointer().tooltip("More ways to save the chart")
    .on_click((_e, cx) => onOpen(true, cx))
    .child(svg(`${ICONS}/chevron-down.svg`).size(11));
  const leadOf = (way) => (way.id === "picture" ? saveIcon(t.muted) : svg(`${ICONS}/monitor.svg`).size(13));
  const menu = () => waysList({ t, id: "save-way", ways: SAVE_WAYS, leadOf, cursor, list, onOpen, onPick, onKey }).mt(0).mb(6);
  return Popup.new("save-ways-list", trigger).anchor("bottom_right").when(isOpen, (el) => el.content(menu()));
}

export const pageStrip = ({ t, words, onSave, onCancel }) => askStrip({
  t, id: "save-page", words, yes: { label: "Save", tip: "Choose a folder for the page" }, noTip: "Save nothing (esc)", onYes: onSave, onNo: onCancel,
});

export function savingStrip({ t, saving }) {
  return h_flex().id("saving-page").h(34).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border).text_size(12)
    .child(svg(`${ICONS}/spinner.svg`).size(12).flex_none().text_color(t.working).spin(900))
    .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(`Saving ${saving.name} as a web page · ${saving.done} of ${saving.total} levels`));
}
