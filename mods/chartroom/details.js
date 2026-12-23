import { div, svg } from "gpui-kit";
import { h_flex, Input, Popup, TextView, v_flex } from "gpui-base";
import { MODELS, modelLabel } from "./models.js";
import { heading, ICONS, TYPE, stopPress, ROW_HEIGHT, plural, kindOf, section, thin } from "./ui-kit.js";
import { impactSection, affectedBy, impactLine } from "./impact-details.js";

export function detailsView({ t, details, level, chart, onPick, onOpen, ask, explain, impact = null, onEdit = null }) {
  const body = details ? cardDetails(t, details, onPick, onOpen, explain, impact, onEdit) : levelDetails(t, level, chart);
  return v_flex().size_full().min_h(0)
    .child(v_flex().id("details").flex_1().min_h(0).overflow_y_scrollbar().px(8).py(8).gap(2).children(body)
      .children(answers(t, ask)))
    .child(askBar(t, ask));
}

function answers(t, ask) {
  if (!ask.asks.length) return [];
  return [
    heading(t, `Asked  ${ask.asks.length}`).pt(10),
    ...ask.asks.map((one) => answerCard(t, one, ask)),
  ];
}

function answerCard(t, one, ask) {
  const isShown = ask.shownId === one.id;
  const body = one.status === "done" ? div().text_size(TYPE.read).line_height(TYPE.readLine).text_color(t.muted).child(TextView.markdown(`answer-text-${one.id}`, one.answer || ""))
    : one.status === "asking" ? h_flex().gap(6).items_center().text_size(TYPE.label).text_color(t.dim).child(svg(`${ICONS}/spinner.svg`).size(11).spin(900)).child("Your Claude is reading the code…")
      : div().text_size(TYPE.label).text_color(t.blocked).child(one.status === "stopped" ? "Stopped." : `No answer: ${one.error ?? "for no reason it gave"}`);
  return v_flex().id(`answer-${one.id}`).mx(2).my(3).px(10).py(8).gap(6).rounded(8).border_1().border_color(isShown ? t.accent : t.border).bg(t.background)
    .when(one.status === "done" && (one.cards?.length ?? 0) > 0, (el) => el.cursor_pointer().hover((s) => s.border_color(t.accent)).on_click((_e, cx) => ask.onShow(one, cx)))
    .child(h_flex().gap(6).items_start()
      .child(div().flex_1().min_w(0).text_size(TYPE.strong).font_medium().text_color(t.foreground).child(one.question))
      .when("model" in one, (el) => el.child(div().flex_none().pt(1).text_size(TYPE.small).text_color(t.dim).child(modelLabel(one.model))))
      .when(one.status === "asking", (el) => el.child(div().id(`stop-${one.id}`).flex_none().text_size(TYPE.small).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_mouse_down("left", stopPress).on_click((_e, cx) => ask.onStop(one, cx)).child("Stop"))))
    .child(body)
    .when(one.status === "done" && (one.cards?.length ?? 0) > 0, (el) => el.child(div().text_size(TYPE.small).text_color(isShown ? t.accent : t.dim)
      .child(isShown ? `Lit on the chart: ${one.cards.length}` : `${one.cards.length} on the chart: click to light them`)));
}

function askBar(t, ask) {
  if (!ask.canAsk) return div().flex_none().px(14).py(8).border_t(1).border_color(t.border).text_size(TYPE.label).text_color(t.dim).child(ask.reason);
  return v_flex().flex_none().px(10).pt(6).pb(10).gap(5).border_t(1).border_color(t.border)
    .child(div().px(2).text_size(TYPE.small).text_color(t.dim).truncate().child(`Ask your Claude about ${ask.subject}`))
    .child(h_flex().gap(6)
      .child(div().id("ask-field").flex_1().min_w(0).h(30).px(10).flex().items_center().rounded(8).border_1().border_color(ask.isTyping ? t.accent : t.border)
        .cursor_text().on_mouse_down("left", stopPress).child(Input.new(ask.field).h_full().text_size(TYPE.read).text_color(t.foreground)))
      .child(modelPicker(t, ask))
      .child(div().id("ask").flex_none().h(30).px(12).flex().items_center().rounded(8).bg(t.solid).text_color(t.solid_foreground).text_size(TYPE.label).cursor_pointer()
        .on_mouse_down("left", stopPress).on_click((_e, cx) => ask.onAsk(cx)).child("Ask")));
}

function modelPicker(t, ask) {
  const chosen = MODELS.find((one) => one.id === ask.model) ?? MODELS[0];
  const trigger = h_flex().id("ask-model").flex_none().h(30).px(10).gap(5).items_center().rounded(8).border_1()
    .border_color(ask.isModelOpen ? t.accent : t.border).text_size(TYPE.label).text_color(ask.isModelOpen ? t.foreground : t.muted)
    .role("combo_box").cursor_pointer().hover((s) => s.text_color(t.foreground)).tooltip("The model your question is asked on (m)")
    .on_click((_e, cx) => ask.onModelOpen(true, cx))
    .child(chosen.label)
    .child(svg(`${ICONS}/chevron-down.svg`).size(12));
  const row = (one, index) => h_flex().id(`ask-model-${index}`).h(ROW_HEIGHT).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer()
    .role("list_box_option").when(index === ask.modelCursor, (el) => el.bg(t.selected).aria_active_descendant()).hover((s) => s.bg(t.hover))
    .on_mouse_down("left", stopPress)
    .on_click((_e, cx) => ask.onModel(one.id, cx))
    .child(div().flex_1().text_size(TYPE.label).text_color(t.foreground).child(one.label))
    .child(one.id === chosen.id ? svg(`${ICONS}/check.svg`).size(13).flex_none().text_color(t.accent) : div().w(13).flex_none());
  const list = v_flex().id("ask-models").role("list_box").track_focus(ask.modelList).w(170).p(4).gap(1).rounded(8).border_1().border_color(t.border).bg(t.background)
    .on_key_down((e, cx) => ask.onModelKey(e, cx))
    .on_mouse_down_out((_e, cx) => {
      cx.stop_propagation();
      ask.onModelOpen(false, cx);
    })
    .child(div().px(8).pt(2).pb(2).text_size(TYPE.small).font_medium().text_color(t.muted).child("Ask on"))
    .children(MODELS.map(row));
  return Popup.new("ask-model-list", trigger).anchor("bottom_right").when(ask.isModelOpen, (el) => el.content(list));
}

function levelDetails(t, level, chart) {
  const part = level.focus === null ? null : level.trail.at(-1);
  const summary = part ? chart.nodes.get(level.focus)?.summary : chart.summary;
  const parts = level.inside.filter((card) => card.kind !== "file").length;
  const files = level.inside.length - parts;
  const counts = [parts ? plural(parts, "part") : "", files ? plural(files, "file") : ""].filter(Boolean).join(" · ");
  return [
    head(t, part?.label ?? chart.name, counts),
    text(t, summary || ""),
    div().px(8).pt(6).text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.dim).child("Pick a card to see what it uses and what uses it. Double-click one with › to go inside."),
  ];
}

function cardDetails(t, { card, uses, usedBy }, onPick, onOpen, explain, impact, onEdit) {
  const isSource = Boolean(impact?.section);
  return [
    head(t, card.label, kindOf(card).word, card.isOpenable ? openButton(t, card, onOpen) : onEdit ? editButton(t, onEdit) : null),
    text(t, card.summary),
    ...(isSource ? impactSection(t, impact) : impactLine(t, impact)),
    ...affectedBy(t, impact?.affected),
    ...explained(t, explain),
    ...(card.kind === "file" ? fileFacts(t, card, onEdit) : []),
    ...(isSource ? [] : [...section(t, "Uses", uses, "to", onPick), ...section(t, "Used by", usedBy, "from", onPick)]),
  ];
}

function explained(t, explain) {
  const one = explain?.record;
  if (!one) return [];
  if (one.status === "none" || one.status === "failed" || one.status === "stopped") {
    return [v_flex().mx(4).mt(6).mb(4).gap(5)
      .when(one.status !== "none", (el) => el.child(div().px(4).text_size(TYPE.label).text_color(t.dim).child(`Not explained: ${one.error ?? "it stopped"}`)))
      .child(h_flex().id("explain").min_h(48).px(10).py(8).gap(10).items_center().rounded(10).border_1().border_color(thin(t.accent, "55")).bg(thin(t.accent, "10"))
        .cursor_pointer().hover((s) => s.bg(thin(t.accent, "22")).border_color(t.accent))
        .on_mouse_down("left", stopPress).on_click((_e, cx) => explain.onExplain(cx))
        .child(div().size(28).flex_none().rounded(7).bg(thin(t.accent, "2e")).flex().items_center().justify_center()
          .child(svg(`${ICONS}/${one.status === "none" ? "search" : "square-pen"}.svg`).size(14).text_color(t.accent)))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(TYPE.strong).font_semibold().text_color(t.accent).child(one.status === "none" ? "Explain this" : "Try again"))
          .child(div().text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.muted).child("Your Claude reads it: what it does, how it works, what to watch out for")))
        .child(div().flex_none().px(6).py(1).rounded(5).border_1().border_color(t.border).bg(t.background).text_size(TYPE.small).font_medium().text_color(t.muted).child("e")))];
  }
  const body = one.status === "done" ? div().text_size(TYPE.read).line_height(TYPE.readLine).text_color(t.foreground).child(TextView.markdown(`explained-${one.id ?? one.card}`, one.answer || ""))
    : one.status === "asking" ? h_flex().gap(6).items_center().text_size(TYPE.label).text_color(t.dim).child(svg(`${ICONS}/spinner.svg`).size(11).spin(900)).child("Your Claude is reading it…")
      : div().text_size(TYPE.label).text_color(t.dim).child(`Not explained: ${one.error ?? "it stopped"}`);
  return [v_flex().mx(4).mt(6).mb(4).px(11).py(9).gap(6).rounded(8).border_1().border_color(thin(t.accent, "55")).bg(thin(t.accent, "12"))
    .child(h_flex().flex_wrap().gap(6).items_center()
      .child(div().size(6).flex_none().rounded_full().bg(t.accent))
      .child(div().flex_shrink_1().min_w(0).truncate().text_size(TYPE.small).font_medium().text_color(t.accent).child(one.model ? `Explained by your Claude · ${modelLabel(one.model)}` : "Explained by your Claude"))
      .child(div().flex_1())
      .when(one.status === "done" && (one.cards?.length ?? 0) > 0, (el) => el.child(div().flex_none().text_size(TYPE.small).text_color(t.dim).child(`${one.cards.length} lit on the chart`))))
    .child(body)];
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
