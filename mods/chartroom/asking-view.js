import { div, PathBuilder, svg } from "gpui-kit";
import { h_flex, Popup, Textarea, TextView, v_flex } from "gpui-base";
import { withHeadings } from "./answer-text.js";
import { answerToReplyTo } from "./conversations.js";
import { MODELS, modelLabel } from "./models.js";
import { heading, ICONS, iconOf, keyHint, ROW_HEIGHT, stopPress, thin, TYPE } from "./ui-kit.js";

const ASK_CONTEXT = "ChartroomAsk";
export const ASK_KEYS = [{ keystroke: "enter", action: "chartroom_ask", context: `${ASK_CONTEXT} > Input` }];

const ARRIVE = { duration: 400, easing: "ease-out" };
const WAIT_LINES = [97, 90, 58];

const LEVEL_QUESTIONS = ["How does it fit together?", "Where do I start reading?"];
const CARD_QUESTIONS = ["What breaks if it changes?", "How does it work?", "Where do I start reading?"];
const SERVICE_QUESTIONS = ["What do we use it for?", "What breaks if it is down?"];

export function suggestionsFor({ isCard, kind, words }) {
  const all = !isCard ? LEVEL_QUESTIONS : kind === "external" ? SERVICE_QUESTIONS : CARD_QUESTIONS;
  return !words || all.includes(words) ? all : [];
}

function waiting(t, { id, color, words, onStop }) {
  return v_flex().gap(8)
    .children(WAIT_LINES.map((share, index) => div().id(`${id}-line-${index}`).w(`${share}%`).h(9).rounded(5).bg(color)
      .loop("opacity", index % 2 ? { from: 1, to: 0.35, period: 2500 } : { from: 0.35, to: 1, period: 2200 + index * 300 })))
    .child(h_flex().gap(7).items_center()
      .child(div().id(`${id}-dot`).size(6).flex_none().rounded_full().bg(t.working).loop("opacity", { from: 0.35, to: 1, period: 1400 }))
      .child(div().flex_1().min_w(0).truncate().text_size(TYPE.small).text_color(t.dim).child(words))
      .child(div().id(`${id}-stop`).flex_none().px(8).py(1).rounded(6).border_1().border_color(t.border).text_size(TYPE.small).text_color(t.foreground)
        .cursor_pointer().hover((s) => s.bg(t.hover)).on_mouse_down("left", stopPress).on_click((_e, cx) => onStop(cx)).child("Stop")));
}

const answerText = (id, isArriving) => div().id(id).text_size(TYPE.read).line_height(TYPE.readLine).opacity(isArriving ? 0 : 1).transition("opacity", ARRIVE);

export function answers(t, ask) {
  if (!ask.conversations.length) return [];
  return [
    heading(t, `Asked  ${ask.conversations.length}`).mt(2).pt(10),
    ...ask.conversations.flatMap(({ asks }) => conversation(t, asks, ask)),
  ];
}

// Not wrapped in one element, as `scroll_to_item` only reaches direct children of the list and a reply has to scroll into view.
function conversation(t, asks, ask) {
  const has = (id) => asks.some((one) => one.id === id);
  const frame = has(ask.shownId) ? t.accent : has(ask.replying?.id) || asks.some((one) => one.status === "asking") ? thin(t.accent, "44") : t.border;
  const last = answerToReplyTo(asks);
  return asks.map((one, index) => answerCard(t, one, ask, { frame, isFirst: index === 0, isLast: index === asks.length - 1, canReply: one === last }));
}

function answerCard(t, one, ask, { frame, isFirst, isLast, canReply }) {
  const hasCards = one.status === "done" && (one.cards?.length ?? 0) > 0;
  return v_flex().id(`answer-${one.id}`).flex_none().mx(2).border_l(1).border_r(1).border_color(frame).bg(t.background)
    .when(isFirst, (el) => el.mt(5).border_t(1).rounded_t(8))
    .when(isLast, (el) => el.mb(3).border_b(1).rounded_b(8))
    .when(hasCards, (el) => el.cursor_pointer().hover((s) => (isFirst && isLast ? s.border_color(t.accent) : s.bg(t.hover))).on_click((_e, cx) => ask.onShow(one, cx)))
    .child(v_flex().px(10).py(8).gap(one.status === "asking" ? 9 : 6).when(!isFirst, (el) => el.border_t(1).border_color(t.border))
      .child(h_flex().gap(6).items_start()
        .child(div().flex_1().min_w(0).text_size(TYPE.strong).font_medium().text_color(t.foreground).child(one.question))
        .when("model" in one, (el) => el.child(div().flex_none().pt(1).text_size(TYPE.small).text_color(t.dim).child(modelLabel(one.model)))))
      .child(answerBody(t, one, ask))
      .when(hasCards || canReply, (el) => el.child(answerFoot(t, one, ask, { hasCards, canReply }))));
}

function answerBody(t, one, ask) {
  if (one.status === "done") return answerText(`answer-body-${one.id}`, ask.arriving === one.id).text_color(t.muted).child(TextView.markdown(`answer-text-${one.id}`, withHeadings(one.answer || "")));
  if (one.status === "asking") return waiting(t, { id: `answer-${one.id}`, color: thin(t.foreground, "17"), words: "Your Claude is reading the code", onStop: (cx) => ask.onStop(one, cx) });
  return div().text_size(TYPE.label).text_color(t.blocked).child(one.status === "stopped" ? "Stopped." : `No answer: ${one.error ?? "for no reason it gave"}`);
}

function answerFoot(t, one, ask, { hasCards, canReply }) {
  const isShown = ask.shownId === one.id;
  return h_flex().gap(8).items_center()
    .child(div().flex_1().min_w(0).when(hasCards, (el) => el.text_size(TYPE.small).text_color(isShown ? t.accent : t.dim)
      .child(isShown ? `Lit on the chart: ${one.cards.length}` : `${one.cards.length} on the chart: click to light them`)))
    .when(canReply, (el) => el.child(replyButton(t, one, ask)));
}

function replyButton(t, one, ask) {
  const isOn = ask.replying?.id === one.id;
  return div().id(`answer-${one.id}-reply`).flex_none().h(22).px(8).flex().items_center().rounded(6).border_1().text_size(TYPE.label)
    .border_color(isOn ? thin(t.accent, "66") : t.border).text_color(isOn ? t.accent : t.muted)
    .cursor_pointer().hover((s) => s.border_color(thin(t.accent, "88")).text_color(t.accent))
    .tooltip(isOn ? "Ask something new instead" : "Ask on from this answer")
    .on_mouse_down("left", stopPress).on_click((_e, cx) => ask.onReply(one, cx)).child(isOn ? "Replying" : "Reply");
}

export function explained(t, explain, label) {
  const one = explain?.record;
  if (one?.status !== "asking" && one?.status !== "done") return [];
  const isAsking = one.status === "asking";
  const title = isAsking ? `Your Claude explains ${label}` : one.model ? `Explained by your Claude · ${modelLabel(one.model)}` : "Explained by your Claude";
  const body = isAsking ? waiting(t, { id: "explaining", color: thin(t.accent, "33"), words: "Your Claude is reading it", onStop: explain.onStop })
    : answerText(`explained-body-${one.card}`, explain.isArriving).text_color(t.foreground).child(TextView.markdown(`explained-${one.id ?? one.card}`, withHeadings(one.answer || "")));
  return [v_flex().mx(4).mt(6).mb(4).px(11).py(9).gap(isAsking ? 9 : 6).rounded(8).border_1().border_color(thin(t.accent, "55")).bg(thin(t.accent, "12"))
    .child(h_flex().flex_wrap().gap(6).items_center()
      .child(div().size(6).flex_none().rounded_full().bg(t.accent))
      .child(div().flex_shrink_1().min_w(0).truncate().text_size(TYPE.small).font_medium().text_color(t.accent).child(title))
      .child(div().flex_1())
      .when(!isAsking && (one.cards?.length ?? 0) > 0, (el) => el.child(div().flex_none().text_size(TYPE.small).text_color(t.dim).child(`${one.cards.length} lit on the chart`))))
    .child(body)];
}

function star(color) {
  const shape = PathBuilder.fill().move_to("50%", "0%").curve_to("100%", "50%", "57%", "43%").curve_to("50%", "100%", "57%", "57%")
    .curve_to("0%", "50%", "43%", "57%").curve_to("50%", "0%", "43%", "43%").close().build();
  return globalThis.window.paint_path(shape, color).size(11).flex_none();
}

export function explainButton(t, explain) {
  const status = explain?.record?.status ?? (explain?.canExplain ? "unknown" : null);
  if (!status || status === "asking" || status === "done") return null;
  const button = h_flex().id("explain").flex_none().h(24).px(8).gap(6).items_center().rounded(6).border_1()
    .border_color(thin(t.accent, "44")).bg(thin(t.accent, "12")).text_size(TYPE.label).text_color(t.accent)
    .child(star(t.accent))
    .child(status === "none" || status === "unknown" ? "Explain" : "Try again")
    .child(keyHint("e", thin(t.accent, "99")));
  if (status === "unknown") return button.opacity(0);
  return button.cursor_pointer().hover((s) => s.bg(thin(t.accent, "24")).border_color(thin(t.accent, "88")))
    .tooltip("Your Claude reads it: what it does, how it works, what to watch out for (e)")
    .on_mouse_down("left", stopPress).on_click((_e, cx) => explain.onExplain(cx));
}

export function notExplained(t, explain) {
  const one = explain?.record;
  if (one?.status !== "failed" && one?.status !== "stopped") return [];
  return [div().px(8).pb(2).text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.dim).child(`Not explained: ${one.error ?? "it stopped"}`)];
}

export function askBox(t, ask) {
  if (!ask.canAsk) return div().flex_none().px(14).py(8).border_t(1).border_color(t.border).text_size(TYPE.label).text_color(t.dim).child(ask.reason);
  return v_flex().flex_none().px(10).pt(8).pb(10).gap(8).border_t(1).border_color(t.border)
    .when(ask.suggestions.length > 0, (el) => el.child(h_flex().flex_wrap().gap(6).children(ask.suggestions.map((words, index) => suggestion(t, ask, words, index)))))
    .child(ask.isLow ? lowBox(t, ask) : fullBox(t, ask));
}

const suggestion = (t, ask, words, index) => div().id(`ask-suggestion-${index}`).h(24).px(10).flex_none().flex().items_center().rounded(12).border_1().border_color(t.border)
  .text_size(TYPE.label).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
  .on_mouse_down("left", stopPress).on_click((_e, cx) => ask.onSuggest(words, cx)).child(words);

const framed = (t, ask, el) => el.id("ask-box").key_context(ASK_CONTEXT).on_action("chartroom_ask", (_e, cx) => ask.onAsk(cx))
  .rounded(12).border_1().border_color(ask.isTyping ? t.accent : t.border).bg(t.background);

const subject = (t, ask) => h_flex().id("ask-subject").min_w(0).gap(6).items_center().text_size(TYPE.small).text_color(t.muted).cursor_text()
  .tooltip(`Ask your Claude about ${ask.subject}`).on_mouse_down("left", stopPress).on_click(() => ask.onFocus())
  .child(svg(iconOf({ kind: ask.kind })).size(12).flex_none().text_color(t.muted));

function replySubject(t, ask, words) {
  const { replying } = ask;
  return h_flex().id("ask-reply").min_w(0).gap(6).items_center().text_size(TYPE.small).text_color(t.muted)
    .child(div().flex_none().child(words))
    .when(!ask.isLow, (el) => el.child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.foreground).child(replying.question.replace(/\s+/g, " "))))
    .child(div().id("ask-reply-off").flex_none().size(16).flex().items_center().justify_center().rounded(4).cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip("Ask something new instead").on_mouse_down("left", stopPress).on_click((_e, cx) => ask.onReply(replying, cx))
      .child(svg(`${ICONS}/x.svg`).size(12).text_color(t.muted)));
}

const subjectName = (t, ask) => div().min_w(0).truncate().font_medium().text_color(t.foreground).child(ask.subject);

const field = (t, ask) => div().id("ask-field").min_w(0).cursor_text().on_mouse_down("left", stopPress)
  .child(Textarea.new(ask.field).text_size(TYPE.read).line_height(TYPE.readLine).text_color(t.foreground));

function fullBox(t, ask) {
  return framed(t, ask, v_flex()).pt(9).pb(8).gap(6)
    .child(ask.replying ? replySubject(t, ask, "Reply to").pl(12).pr(8) : subject(t, ask).px(12).child(div().flex_none().child("About")).child(subjectName(t, ask)))
    .child(field(t, ask).w_full().px(12))
    .child(h_flex().pl(6).pr(8).gap(8).items_center()
      .child(modelPicker(t, ask, "bottom_left"))
      .child(div().flex_1())
      .when(ask.hasWords, (el) => el.child(div().min_w(0).truncate().text_size(TYPE.small).text_color(t.dim).child("↵ ask  ·  ⇧↵ new line")))
      .child(askButton(t, ask)));
}

function lowBox(t, ask) {
  return framed(t, ask, h_flex()).pl(10).pr(5).py(4).gap(8).items_center()
    .child(ask.replying ? replySubject(t, ask, "Reply").flex_none() : subject(t, ask).flex_shrink_1().max_w(120).child(subjectName(t, ask)))
    .child(field(t, ask).flex_1())
    .child(modelPicker(t, ask, "bottom_right"))
    .child(askButton(t, ask));
}

function askButton(t, ask) {
  const button = div().id("ask").flex_none().h(26).px(12).flex().items_center().rounded(8).text_size(TYPE.label).on_mouse_down("left", stopPress).child("Ask");
  if (!ask.hasWords) return button.bg(t.raised).text_color(t.dim);
  return button.bg(t.solid).text_color(t.solid_foreground).cursor_pointer().on_click((_e, cx) => ask.onAsk(cx));
}

function modelPicker(t, ask, anchor) {
  const chosen = MODELS.find((one) => one.id === ask.model) ?? MODELS[0];
  const trigger = h_flex().id("ask-model").flex_none().h(26).px(6).gap(4).items_center().rounded(6)
    .text_size(TYPE.label).text_color(ask.isModelOpen ? t.foreground : t.muted).when(ask.isModelOpen, (el) => el.bg(t.selected))
    .role("combo_box").cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("The model your question is asked on (m)")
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
  return Popup.new("ask-model-list", trigger).anchor(anchor).when(ask.isModelOpen, (el) => el.content(list));
}
