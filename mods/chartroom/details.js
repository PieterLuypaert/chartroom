import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { answers, askBox, explainButton, explained, notExplained } from "./asking-view.js";
import { ICONS, TYPE, ROW_HEIGHT, plural, kindOf, section, thin } from "./ui-kit.js";
import { changesSection } from "./changes-details.js";
import { impactSection, affectedBy, impactButton, impactWords } from "./impact-details.js";

export function detailsView({ t, details, level, chart, onPick, onOpen, ask, explain, boxRows, onSized, impact = null, changes = null, onEdit = null }) {
  const body = details ? cardDetails(t, details, { onPick, onOpen, explain, impact, onEdit, boxRows }) : levelDetails(t, level, chart, changes);
  return v_flex().size_full().min_h(0)
    .child(v_flex().id("details").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(ask.scroll).on_size_change(onSized).px(8).py(8)
      .child(v_flex().flex_none().gap(2).children(body))
      .children(answers(t, ask)))
    .child(askBox(t, ask));
}

function levelDetails(t, level, chart, changes) {
  const part = level.focus === null ? null : level.trail.at(-1);
  const summary = part ? chart.nodes.get(level.focus)?.summary : chart.summary;
  const parts = level.inside.filter((card) => card.kind !== "file").length;
  const files = level.inside.length - parts;
  const counts = [parts ? plural(parts, "part") : "", files ? plural(files, "file") : ""].filter(Boolean).join(" · ");
  return [
    head(t, part?.label ?? chart.name, counts),
    text(t, summary || ""),
    div().px(8).pt(6).text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.dim).child("Pick a card to see what it uses and what uses it. Double-click one with › to go inside."),
    ...changesSection(t, changes),
  ];
}

function cardDetails(t, { card, uses, usedBy }, { onPick, onOpen, explain, impact, onEdit, boxRows }) {
  const isSource = Boolean(impact?.section);
  const listed = (title, ends, side) => section(t, { title, ends, side, of: card.id, boxRows, onPick });
  return [
    head(t, card.label, kindOf(card).word, card.isOpenable ? openButton(t, card, onOpen) : onEdit ? editButton(t, onEdit) : null),
    text(t, card.summary),
    ...actions([explainButton(t, explain), impactButton(t, impact)]),
    ...notExplained(t, explain),
    ...(isSource ? impactSection(t, impact) : impactWords(t, impact)),
    ...affectedBy(t, impact?.affected),
    ...explained(t, explain, card.label),
    ...(card.kind === "file" ? fileFacts(t, card, onEdit) : []),
    ...(isSource ? [] : [...listed("Uses", uses, "to"), ...listed("Used by", usedBy, "from")]),
  ];
}

function actions(all) {
  const buttons = all.filter(Boolean);
  return buttons.length ? [h_flex().flex_wrap().px(8).pt(4).pb(2).gap(6).children(buttons)] : [];
}

function head(t, title, pill, action = null) {
  return h_flex().min_h(ROW_HEIGHT).flex_none().px(8).gap(8).items_center()
    .child(div().min_w(0).truncate().font_semibold().child(title))
    .when(Boolean(pill), (el) => el.child(div().flex_none().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(TYPE.small).text_color(t.muted).child(pill)))
    .child(div().flex_1())
    .when(Boolean(action), (el) => el.child(action));
}

export function text(t, words) {
  return div().px(8).pb(4).text_size(TYPE.read).line_height(TYPE.readLine).text_color(t.muted).child(words || "No description yet.");
}

function openButton(t, card, onOpen) {
  return h_flex().id("details-open").flex_none().h(24).pl(8).pr(4).gap(2).items_center().rounded(6).text_size(TYPE.label).text_color(t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Go inside (↵)")
    .on_click((_e, cx) => onOpen(card, cx))
    .child("Inside").child(svg(`${ICONS}/chevron-right.svg`).size(13));
}

function editButton(t, onEdit) {
  return h_flex().id("details-edit").flex_none().h(24).px(8).gap(5).items_center().rounded(6).text_size(TYPE.label).text_color(t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Open the file in your editor (o)")
    .on_click((_e, cx) => onEdit(null, cx))
    .child(svg(`${ICONS}/square-pen.svg`).size(12)).child("Open");
}

function fileFacts(t, card, onEdit) {
  return [
    div().px(8).pb(4).text_size(TYPE.small).text_color(t.dim).truncate().child(`${card.path} · ${plural(card.loc, "line")}`),
    ...card.routes.map((route, index) => h_flex().min_h(24).flex_none().px(8).gap(8).items_center().text_size(TYPE.label)
      .when(Boolean(onEdit), (el) => el.id(`route-${index}`).rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip(route.l ? `Open the file at line ${route.l}` : "Open the file").on_click((_e, cx) => onEdit(route.l ?? null, cx)))
      .child(div().flex_none().px(5).rounded(4).bg(thin(t.accent, "26")).text_size(TYPE.small).font_semibold().text_color(t.accent).child(route.m))
      .child(div().flex_none().max_w(180).truncate().text_color(t.foreground).child(route.p))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(route.name ?? ""))),
  ];
}
