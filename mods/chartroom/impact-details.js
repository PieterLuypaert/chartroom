import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { ICONS, iconOf, keyHint, plural, TYPE, heading, chainWords, section, thin } from "./ui-kit.js";

const PAGE_ROWS = 60;

export function impactSection(t, impact) {
  const { section } = impact;
  const isUsedBy = section.direction !== "uses";
  const counted = section.counts.parts === 0 ? (isUsedBy ? "Nothing on the chart depends on it." : "It relies on nothing on the chart.")
    : `${plural(section.counts.parts, "part")} and ${plural(section.counts.files, "file")} ${isUsedBy ? "depend on it" : "it relies on"}`;
  const row = (id, icon, label, files, words, chain, onClick) => {
    const isPointed = impact.hovered === id;
    return v_flex().id(`impact-${id}`).flex_none().px(8).py(5).gap(3).rounded(7).cursor_pointer().hover((s) => s.bg(t.hover))
      .when(isPointed, (el) => el.bg(t.hover))
      .on_hover((isHovered, cx) => impact.onHoverRow(id, isHovered, cx))
      .on_click((_e, cx) => onClick(cx))
      .child(h_flex().min_w(0).gap(8).items_center()
        .child(svg(icon).size(13).flex_none().text_color(t.muted))
        .child(div().flex_shrink_1().min_w(0).max_w(170).truncate().child(label))
        .when(files > 0, (el) => el.child(div().flex_none().text_size(TYPE.small).text_color(t.dim).child(plural(files, "file"))))
        .child(div().flex_1().min_w(0).truncate().text_size(TYPE.label).text_color(t.dim).child(words)))
      .when(isPointed && chain.length > 1, (el) => el.child(div().pl(21).text_size(TYPE.small).line_height(TYPE.labelLine).text_color(t.muted).child(chainWords(chain))));
  };
  const words = (one) => (one.steps === 1 ? (one.carries.length ? one.carries.slice(0, 3).join(" · ") + (one.carries.length > 3 ? ` +${one.carries.length - 3}` : "") : "") : `through ${one.through}`);
  const listed = section.groups.flatMap((group) => group.rows.map((one) => ({
    title: `${group.label}  ${group.rows.length}`,
    drawn: () => row(one.id, iconOf(one), one.label, one.files, words(one), one.chain, (cx) => impact.onRow(one, cx)),
  })));
  const elsewhere = section.elsewhere.map((one) => ({
    title: `Elsewhere  ${section.elsewhere.length}`,
    drawn: () => row(`elsewhere:${one.part}`, `${ICONS}/folder.svg`, one.where, one.files, one.steps === 1 ? "directly" : `${one.steps} steps`, one.chain, (cx) => impact.onElsewhere(one, cx)),
  }));
  return [
    h_flex().px(8).pt(6).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().font_semibold().child(section.title))
      .child(div().id("impact-off").flex_none().size(22).flex().items_center().justify_center().rounded(6).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Hide impact (i)")
        .on_click((_e, cx) => impact.onToggle(cx)).child(svg(`${ICONS}/x.svg`).size(13))),
    h_flex().flex_wrap().px(8).pt(4).gap(6)
      .child(segment(t, "impact-way", [["usedBy", "Used by"], ["uses", "Uses"]], section.direction, impact.onDirection))
      .child(segment(t, "impact-steps", [["all", "All steps"], ["direct", "Direct only"]], impact.isDirectOnly ? "direct" : "all", (key, cx) => impact.onDirectOnly(key === "direct", cx))),
    div().px(8).pt(6).text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.foreground).child(counted),
    div().px(8).pb(2).text_size(TYPE.small).text_color(t.dim).child("From the imports and requests the scan found."),
    ...pageOf(t, [...listed, ...elsewhere], impact),
    ...(section.tests ? [heading(t, `Tests  ${plural(section.tests.files, "file")} in ${plural(section.tests.parts, "part")}`)] : []),
  ];
}

// Herdr limits how long a draw may take, and a list it scrolls by itself tells no row that the pointer is on it.
function pageOf(t, rows, { page = 0, onPage }) {
  const last = Math.max(0, Math.ceil(rows.length / PAGE_ROWS) - 1);
  const at = Math.min(page, last);
  const start = at * PAGE_ROWS;
  const shown = rows.slice(start, start + PAGE_ROWS);
  const turn = (id, icon, tip, to) => {
    const isOff = to < 0 || to > last;
    return div().id(id).size(22).flex().items_center().justify_center().rounded(6).text_color(isOff ? t.dim : t.muted).tooltip(tip)
      .when(!isOff, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => onPage(to, cx)))
      .child(svg(`${ICONS}/${icon}.svg`).size(12));
  };
  const pager = h_flex().id("impact-pages").flex_none().px(4).pt(4).gap(2).items_center()
    .child(turn("impact-page-back", "chevron-left", "The rows before", at - 1))
    .child(div().text_size(TYPE.small).text_color(t.muted).child(`${start + 1}–${start + shown.length} of ${rows.length}`))
    .child(turn("impact-page-on", "chevron-right", "The next rows", at + 1));
  return [...(last ? [pager] : []), ...shown.flatMap(({ title, drawn }, index) => [...(title === shown[index - 1]?.title ? [] : [heading(t, title)]), drawn()])];
}

function segment(t, id, options, value, onPick) {
  return h_flex().id(id).flex_none().h(24).p(2).gap(2).rounded(6).border_1().border_color(t.border)
    .children(options.map(([key, label]) => div().id(`${id}-${key}`).h_full().px(7).flex().items_center().rounded(4).text_size(TYPE.small).cursor_pointer()
      .when(key === value, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(key !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
      .on_click((_e, cx) => onPick(key, cx))
      .child(label)));
}

export function affectedBy(t, affected) {
  if (!affected) return [];
  const steps = plural(affected.steps, "step");
  return [v_flex().mx(4).mt(6).mb(2).px(11).py(8).gap(4).rounded(8).border_1().border_color(thin(t.accent, "55")).bg(thin(t.accent, "12"))
    .child(h_flex().flex_wrap().gap(6).items_center()
      .child(div().size(6).flex_none().rounded_full().bg(t.accent))
      .child(div().flex_shrink_1().min_w(0).truncate().text_size(TYPE.small).font_medium().text_color(t.accent)
        .child(affected.isUsedBy ? `Depends on ${affected.source} · ${steps}` : `${affected.source} relies on it · ${steps}`)))
    .child(div().text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.muted).child(chainWords(affected.chain)))
    .child(h_flex().id("impact-back").gap(2).items_center().text_size(TYPE.label).text_color(t.accent).cursor_pointer()
      .hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => affected.onBack(cx))
      .child(`Back to ${affected.source}`).child(svg(`${ICONS}/chevron-right.svg`).size(12)))];
}

export function impactButton(t, impact) {
  if (!impact || impact.section) return null;
  return h_flex().id("details-impact").flex_none().h(24).px(8).gap(6).items_center().rounded(6).border_1()
    .border_color(impact.isOn ? t.accent : t.border).text_size(TYPE.label).text_color(impact.isOn ? t.accent : t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
    .tooltip(impact.isOn ? "Hide what depends on it (i)" : "Light everything that depends on it, any number of steps away (i)")
    .on_click((_e, cx) => impact.onToggle(cx))
    .child(impact.isOn ? "Hide impact" : "Show impact")
    .child(keyHint("i", t.dim));
}

export function impactWords(t, impact) {
  if (!impact?.isOn) return [];
  const { counts } = impact;
  const words = !counts ? "Working out what depends on it…"
    : counts.parts === 0 ? "Nothing on the chart depends on it."
      : `${plural(counts.parts, "part")} and ${plural(counts.files, "file")} depend on it`;
  return [
    div().px(8).pt(2).text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.foreground).child(words),
    div().px(8).pb(4).text_size(TYPE.small).text_color(t.dim).child("From the imports and requests the scan found."),
  ];
}
