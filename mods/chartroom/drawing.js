import { div, svg } from "gpui-kit";
import { h_flex, Popup, v_flex } from "gpui-base";
import { waysList } from "./dropdown.js";
import { STEPS, undescribedWords } from "./drawing-model.js";

const ICONS = "mods/workspace-chrome";

export function countOf(progress) {
  if (!progress) return "";
  if (progress.step === "parts") return progress.note || "";
  if (progress.total) return `${progress.done} of ${progress.total} files`;
  return "";
}

function stepWords(progress) {
  if (progress?.step === "done") return "Finishing";
  const step = STEPS.find((one) => one.step === progress?.step);
  if (!step) return "Starting";
  const count = countOf(progress);
  return count ? `${step.label}: ${count}` : step.label;
}

const smallButton = (t, id, label, tip, onClick) => div().id(id).flex_none().h(24).px(10).flex().items_center().rounded(6).border_1().border_color(t.border)
  .text_size(12).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(tip)
  .on_click((_e, cx) => onClick(cx)).child(label);

export const stopButton = (t, onStop) => smallButton(t, "stop-drawing", "Stop", "Stop drawing (s)", onStop);

export const seeChartButton = (t, onSee) => smallButton(t, "see-chart", "See the chart", "The chart as it was, while the new one is drawn (esc)", onSee);

export function updateStrip({ t, progress, onStop, onSee = null }) {
  const doing = progress?.isUpdate === false ? "Drawing from scratch" : "Updating";
  return h_flex().h(34).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border).text_size(12)
    .child(svg(`${ICONS}/spinner.svg`).size(12).flex_none().text_color(t.working).spin(900))
    .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(`${doing} · ${stepWords(progress)}`))
    .when(Boolean(onSee), (el) => el.child(smallButton(t, "see-drawing", "See the drawing", "Back to the new chart being drawn (⇧U)", onSee)))
    .child(stopButton(t, onStop));
}

export const DRAW_WAYS = [
  { id: "update", label: "Update", about: "Only what changed since the chart", key: "u" },
  { id: "again", label: "Draw again from scratch…", about: "The parts and every file, anew", key: "⇧U" },
];

export function drawMenu({ t, isOpen, cursor, list, onOpen, onPick, onKey }) {
  const trigger = div().id("draw-ways").flex_none().h_full().px(5).flex().items_center().rounded_r(6).border_l(1).border_color(t.border)
    .text_color(isOpen ? t.foreground : t.muted).when(isOpen, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover).text_color(t.foreground))
    .role("combo_box").cursor_pointer().tooltip("More ways to draw the chart")
    .on_click((_e, cx) => onOpen(true, cx))
    .child(svg(`${ICONS}/chevron-down.svg`).size(12));
  const leadOf = (way) => (way.id === "update" ? div().text_size(14).child("↻") : svg(`${ICONS}/layers.svg`).size(13));
  const menu = waysList({ t, id: "draw-way", ways: DRAW_WAYS, leadOf, cursor, list, onOpen, onPick, onKey });
  return Popup.new("draw-ways-list", trigger).h_full().anchor("top_right").when(isOpen, (el) => el.content(menu));
}

export function askStrip({ t, id, words, yes, noTip, onYes, onNo }) {
  const action = (key, label, isSolid, tip, act) => div().id(key).flex_none().h(24).px(10).flex().items_center().rounded(6).text_size(12).cursor_pointer()
    .when(isSolid, (el) => el.bg(t.solid).text_color(t.solid_foreground))
    .when(!isSolid, (el) => el.border_1().border_color(t.border).text_color(t.foreground).hover((s) => s.bg(t.hover)))
    .tooltip(tip).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => act(cx)).child(label);
  return h_flex().flex_none().px(14).py(9).gap(8).items_start().border_b(1).border_color(t.border).text_size(12)
    .child(div().mt(5).size(7).flex_none().rounded_full().bg(t.accent))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(div().font_medium().text_color(t.foreground).child(words.ask))
      .child(div().text_size(11.5).line_height("16px").text_color(t.muted).child(words.detail))
      .child(h_flex().mt(6).gap(6).items_center()
        .child(action(`${id}-yes`, yes.label, true, yes.tip, onYes))
        .child(action(`${id}-no`, "Not now", false, noTip, onNo))));
}

export const againStrip = ({ t, words, onDraw, onCancel }) => askStrip({
  t, id: "draw-again", words, yes: { label: "Draw again", tip: "Your Claude draws the chart anew" }, noTip: "Keep the chart as it is (esc)", onYes: onDraw, onNo: onCancel,
});

function movedOnWords(changed) {
  const parts = [changed?.commits ? `${changed.commits} commit${changed.commits === 1 ? "" : "s"}` : "", changed?.files ? `${changed.files} file${changed.files === 1 ? "" : "s"} not committed` : ""].filter(Boolean);
  return parts.length ? `The code moved on since this chart: ${parts.join(", ")}` : "";
}

export function behindStrip({ t, changed, undescribed, isOwn, onUpdate }) {
  const words = [undescribedWords(undescribed), movedOnWords(changed)].filter(Boolean).join(" ");
  return h_flex().h(36).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border).text_size(12)
    .child(div().size(7).flex_none().rounded_full().bg(t.accent))
    .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(words))
    .when(Boolean(onUpdate), (el) => el.child(div().id("update-chart").flex_none().h(24).px(10).flex().items_center().rounded(6).bg(t.solid).text_color(t.solid_foreground).text_size(12)
      .cursor_pointer().tooltip(isOwn ? `Your Claude reads only what changed${undescribed ? " or has no description" : ""} (u)` : "Your Claude draws the Chartroom's own chart (u)")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => onUpdate(cx)).child(isOwn ? "Update the chart" : "Draw it")));
}

export function endedWords(progress, log = "") {
  if (progress?.limit) return progress.error;
  if (progress?.step === "failed") return `The last drawing failed: ${progress.error || log || "for no reason it gave"}`;
  if (progress?.step === "stopped") return "The last drawing was stopped.";
  if (!progress) return log && `The last drawing ended before it began: ${log}`;
  return progress.step === "done" ? "" : `The last drawing ended before it was done${log ? `: ${log}` : "."}`;
}
