import { div, svg, PathBuilder } from "gpui-kit";
import { h_flex, Input, Popup, Scrollbar, TextView, v_flex, v_virtual_list } from "gpui-base";
import { MODELS, modelLabel } from "./models.js";

// Herdr draws no asset reached through the link install.sh makes.
const ICONS = "mods/workspace-chrome";
const KINDS = {
  ui: { word: "app", icon: "monitor" },
  service: { word: "server", icon: "terminal" },
  worker: { word: "background jobs", icon: "clock" },
  feature: { word: "feature", icon: "folder" },
  library: { word: "shared code", icon: "layers" },
  data: { word: "data", icon: "archive" },
  config: { word: "setup", icon: "settings" },
  test: { word: "tests", icon: "circle-check" },
  external: { word: "outside service", icon: "server" },
  file: { word: "file", icon: "file-text" },
  misc: { word: "other", icon: "folder" },
};
const LINE_WIDTH = 1.2;
const BUSY_LINES = 18;
const LIT_LINE_WIDTH = 1.8;
const ROW_HEIGHT = 28;
const FOUND_ROW = 40;
const FOUND_SHOWN = 10;

const kindOf = (card) => KINDS[card.kind] ?? KINDS.misc;
const iconOf = (card) => `${ICONS}/${kindOf(card).icon}.svg`;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const thin = (color, alpha) => (/^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : color);

function subline(card) {
  if (card.kind === "file") {
    const folder = card.path.split("/").slice(-3, -1).join("/");
    return [folder, card.routes.length ? plural(card.routes.length, "endpoint") : ""].filter(Boolean).join(" · ");
  }
  const files = card.stats?.files;
  return files ? `${kindOf(card).word} · ${plural(files, "file")}` : kindOf(card).word;
}

export function chartView({ t, laid, selected, hovered, lighted = new Set(), impact = null, isInstant = false, onPick, onHover, levelKey, isEntering, isLitEntering, isMoving }) {
  const lines = laid.lines ?? laid.curves;
  const touches = (line, id) => Boolean(id) && (line.from === id || line.to === id);
  const isLighted = (line) => lighted.has(line.from) && lighted.has(line.to);
  const lit = impact ? lines.filter((line) => impact.lines.has(line.key ?? `${line.from}>${line.to}`)) : lines.filter((line) => touches(line, selected) || isLighted(line));
  const isLit = new Set(lit);
  const hot = lines.filter((line) => !isLit.has(line) && touches(line, hovered));
  const zoom = laid.zoom ?? 1;
  const isElk = Boolean(laid.lines);
  const isFocused = Boolean(selected || hovered || lighted.size || impact);
  const all = geometryOf(laid, lines, zoom);
  const impactFor = (box) => {
    if (!impact) return {};
    const one = impact.cards.get(box.id) ?? null;
    return { impact: one, isSource: impact.sources.has(box.id), isDimmed: !impact.sources.has(box.id) && !one, chain: one && impact.chainOf ? impact.chainOf(one.ref) : null };
  };
  const card = (box) => (isElk ? elkCard : plainCard)(t, { ...box, isLighted: lighted.has(box.id), isInstant, ...impactFor(box) }, box.id === selected, onPick, onHover, zoom, laid.direction);
  const litKey = impact ? `impact-${[...impact.lines].sort().join("|")}` : `${selected}-${lighted.size}`;
  return div().id(`level-${levelKey}`).relative().when(isElk, (el) => el.w(laid.width)).when(!isElk, (el) => el.w_full()).h(laid.height)
    .opacity(isEntering ? 0 : 1).transition("opacity", FADE)
    .children([
      ...(laid.bands ?? []).map((band) => div().absolute().left(band.x).top(band.y + 9 * zoom).w(band.w).h(1).bg(t.border)),
      ...painted(all.strokes, thin(t.dim, quietAlpha(lines.length > BUSY_LINES, isFocused)), "lines", isMoving),
      ...painted(strokePaths(hot, LINE_WIDTH), thin(t.accent, "90"), `hot-${hovered}`, false),
      ...painted(strokePaths(lit, LIT_LINE_WIDTH), t.accent, `lit-${litKey}`, isLitEntering),
      ...laid.cards.map(card),
      ...(isElk ? [...painted(all.rings, [t.chrome, t.dim], "ports", isMoving), ...painted(ringPaths(lit, zoom), [t.chrome, t.accent], `lit-ports-${litKey}`, isLitEntering)] : []),
      ...(laid.bands ?? []).map((band) => div().absolute().left(band.x).top(band.y).px(6 * zoom).bg(t.chrome).rounded(4)
        .text_size(11 * zoom).font_medium().text_color(t.dim).child(`${band.label}  ${band.count}`)),
    ]);
}

const quietAlpha = (isBusy, isFocused) => (isBusy ? (isFocused ? "26" : "4a") : isFocused ? "60" : "b0");

const FADE = { duration: 180, easing: "ease-out" };
const GLIDE = { duration: 220, easing: "ease-out" };
const RADIUS = 9;

const built = new WeakMap();
function geometryOf(laid, lines, zoom) {
  if (!built.has(laid)) built.set(laid, { strokes: strokePaths(lines, LINE_WIDTH), rings: laid.lines ? ringPaths(lines, zoom) : [] });
  return built.get(laid);
}

export const prebuildLines = (laid) => geometryOf(laid, laid.lines ?? laid.curves, laid.zoom ?? 1);

function painted(paths, colors, id, isHidden) {
  return paths.map((path, index) => window.paint_path(path, Array.isArray(colors) ? colors[index] : colors).id(`${id}-${index}`).absolute().top(0).left(0).size_full()
    .opacity(isHidden ? 0 : 1).transition("opacity", FADE));
}

function strokePaths(lines, width) {
  if (!lines.length) return [];
  let stroke = PathBuilder.stroke(width);
  let heads = PathBuilder.fill();
  let hasHeads = false;
  for (const line of lines) {
    if (line.points) stroke = rounded(stroke, line.points);
    else {
      stroke = stroke.move_to(line.start[0], line.start[1]).cubic_bezier_to(line.end[0], line.end[1], line.c1[0], line.c1[1], line.c2[0], line.c2[1]);
      heads = heads.add_polygon(line.arrow, true);
      hasHeads = true;
    }
  }
  return hasHeads ? [stroke.build(), heads.build()] : [stroke.build()];
}

function rounded(builder, points) {
  let path = builder.move_to(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i - 1];
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const into = Math.hypot(cx - px, cy - py);
    const out = Math.hypot(nx - cx, ny - cy);
    if (into < 0.5 || out < 0.5) continue;
    const r = Math.min(RADIUS, into / 2, out / 2);
    path = path.line_to(cx - ((cx - px) / into) * r, cy - ((cy - py) / into) * r).curve_to(cx + ((nx - cx) / out) * r, cy + ((ny - cy) / out) * r, cx, cy);
  }
  const last = points.at(-1);
  return path.line_to(last[0], last[1]);
}

function ringPaths(lines, zoom) {
  if (!lines.length) return [];
  const r = Math.max(2.4, 3.2 * zoom);
  const circle = (builder, x, y) => builder.move_to(x + r, y).arc_to(r, r, 0, false, true, x - r, y).arc_to(r, r, 0, false, true, x + r, y).close();
  let ground = PathBuilder.fill();
  let edge = PathBuilder.stroke(1.2);
  for (const line of lines) {
    for (const [x, y] of [line.points[0], line.points.at(-1)]) {
      ground = circle(ground, x, y);
      edge = circle(edge, x, y);
    }
  }
  return [ground.build(), edge.build()];
}

function twoLines(words, width, size) {
  const max = Math.max(8, Math.floor(width / (size * 0.53)));
  const rest = (words || "").split(/\s+/).filter(Boolean);
  let first = "";
  while (rest.length && (first ? first.length + 1 : 0) + rest[0].length <= max) first += (first ? " " : "") + rest.shift();
  return [first || rest.shift() || "", rest.join(" ")].filter(Boolean);
}

function framed(el, t, box, isSelected, onPick, onHover, zoom = 1) {
  return el.id(`card-${box.id}`).absolute().left(box.x).top(box.y).w(box.w).h(box.h)
    .when(!box.isInstant, (card) => card.transition("left", GLIDE).transition("top", GLIDE).transition("width", GLIDE))
    .border_1().border_color(isSelected || box.isLighted || box.isSource || box.impact ? t.accent : t.border).cursor_pointer().hover((s) => s.bg(t.hover))
    .when(Boolean(box.isSource), (card) => card.border_2())
    .when(Boolean(box.isDimmed), (card) => card.opacity(DIMMED))
    .tooltip(box.chain?.length > 1 ? chainWords(box.chain) : box.summary || box.label)
    .on_hover((isHovered, cx) => onHover?.(box.id, isHovered, cx))
    .on_click((event, cx) => onPick(box, event.click_count >= 2, cx));
}

const DIMMED = 0.35;
const STEP_TINTS = ["40", "26", "14"];
const impactTint = (t, box) => (box.impact ? thin(t.accent, STEP_TINTS[Math.min(box.impact.steps, STEP_TINTS.length) - 1]) : null);

function impactMark(t, box, size, zoom, isRound = false) {
  return div().size(size).flex_none().rounded(isRound ? size / 2 : 5 * zoom).bg(t.accent).flex().items_center().justify_center()
    .when(Boolean(box.isSource), (el) => el.child(svg(iconOf(box)).size(size * 0.6).text_color(t.background)))
    .when(!box.isSource, (el) => el.text_size(size * 0.62).font_bold().text_color(t.background).child(String(box.impact.steps)));
}

function impactWords(box) {
  if (box.isSource) return "source";
  const { files } = box.impact;
  const total = box.kind === "file" ? 0 : box.stats?.files ?? 0;
  if (!files) return "affected";
  return total ? `${files} of ${plural(total, "file")} affected` : box.kind === "file" ? "affected" : `${plural(files, "file")} affected`;
}

const chevron = (t, size) => svg(`${ICONS}/chevron-right.svg`).size(size).flex_none().text_color(t.dim);

function elkCard(t, box, isSelected, onPick, onHover, zoom, direction) {
  const ground = isSelected ? t.selected : impactTint(t, box) ?? (box.isLighted ? thin(t.accent, "1c") : box.isInside && box.kind !== "external" ? t.background : t.chrome);
  const isMarked = Boolean(box.isSource || box.impact);
  if (!box.isInside || box.kind === "external") {
    return framed(h_flex(), t, box, isSelected, onPick, onHover, zoom).rounded(box.h / 2).bg(ground).pl(13 * zoom).pr(11 * zoom).gap(7 * zoom).items_center()
      .child(isMarked ? impactMark(t, box, 15 * zoom, zoom, true) : svg(iconOf(box)).size(13 * zoom).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5 * zoom).text_color(t.muted).child(box.label))
      .when(box.isOpenable, (el) => el.child(chevron(t, 11 * zoom)));
  }
  const isTall = direction === "RIGHT";
  const route = box.kind === "file" && isTall ? box.routes?.[0] : null;
  const width = box.w - 52 * zoom;
  const about = isTall ? twoLines(box.summary || subline(box), width, 11.8 * zoom).slice(0, route ? 1 : 2) : [subline(box)];
  const lines = isMarked ? [impactWords(box), ...about].slice(0, about.length) : about;
  const name = h_flex().min_w(0).gap(8 * zoom).items_center()
    .child(div().flex_1().min_w(0).truncate().text_size(13 * zoom).font_semibold().text_color(t.foreground).child(box.label))
    .when(box.isOpenable, (el) => el.child(chevron(t, 12 * zoom)));
  const words = lines.map((line, index) => div().min_w(0).truncate().text_size((isTall ? 11.8 : 11) * zoom)
    .text_color(isMarked && index === 0 ? t.accent : isTall ? t.muted : t.dim).when(isMarked && index === 0, (el) => el.font_medium()).child(line));
  const lead = isMarked ? impactMark(t, box, 20 * zoom, zoom)
    : div().size(20 * zoom).flex_none().rounded(5 * zoom).bg(t.raised).flex().items_center().justify_center().child(svg(iconOf(box)).size(12 * zoom).text_color(t.muted));
  return framed(h_flex(), t, box, isSelected, onPick, onHover, zoom).rounded(9 * zoom).bg(ground).pl(14 * zoom).pr(11 * zoom).gap(8 * zoom).items_center()
    .child(lead)
    .child(v_flex().flex_1().min_w(0).gap(4 * zoom).justify_center().child(name).children(words)
      .when(Boolean(route), (el) => el.child(routeChip(t, route, box.routes.length - 1, zoom))));
}

function routeChip(t, route, more, zoom) {
  return h_flex().min_w(0).gap(6 * zoom).items_center()
    .child(div().flex_none().px(4 * zoom).rounded(3).bg(thin(t.accent, "26")).text_size(9.5 * zoom).font_semibold().text_color(t.accent).child(route.m))
    .child(div().min_w(0).truncate().font_family("JetBrains Mono").text_size(10.5 * zoom).text_color(t.muted).child(route.p))
    .when(more > 0, (el) => el.child(div().flex_none().text_size(10.5 * zoom).text_color(t.dim).child(`+${more}`)));
}

function plainCard(t, box, isSelected, onPick, onHover) {
  const isInside = box.isInside;
  const isMarked = Boolean(box.isSource || box.impact);
  const name = h_flex().min_w(0).gap(6).items_center()
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(isInside ? t.foreground : t.muted).child(box.label))
    .when(box.isOpenable, (el) => el.child(chevron(t, 12)));
  const second = div().min_w(0).truncate().text_size(11).text_color(isMarked ? t.accent : t.dim).child(isMarked ? impactWords(box) : subline(box));
  const lead = isMarked ? impactMark(t, box, 16, 1)
    : div().size(16).flex_none().flex().items_center().justify_center().child(svg(iconOf(box)).size(13).text_color(isInside ? t.muted : t.dim));
  return framed(h_flex(), t, box, isSelected, onPick, onHover).pl(13).pr(10).gap(6).items_center().rounded(8)
    .bg(isSelected ? t.selected : impactTint(t, box) ?? (isInside ? t.background : t.chrome))
    .child(lead)
    .child(v_flex().flex_1().min_w(0).gap(2).justify_center().child(name).child(second));
}

// Herdr scales a mod's sizes with its zoom.
const TYPE = { read: 13, readLine: "20px", strong: 13, label: 12, labelLine: "16px", small: 11 };

export function detailsView({ t, details, level, chart, onPick, onOpen, ask, explain, impact = null }) {
  const body = details ? cardDetails(t, details, onPick, onOpen, explain, impact) : levelDetails(t, level, chart);
  return v_flex().size_full().min_h(0)
    .child(v_flex().id("details").flex_1().min_h(0).overflow_y_scrollbar().px(8).py(8).gap(2).children(body)
      .children(answers(t, ask)))
    .child(askBar(t, ask));
}

const stopPress = (_e, cx) => cx.stop_propagation();

const heading = (t, words) => div().px(8).pt(8).pb(2).text_size(TYPE.small).font_medium().text_color(t.muted).child(words);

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

function cardDetails(t, { card, uses, usedBy }, onPick, onOpen, explain, impact) {
  const isSource = Boolean(impact?.section);
  return [
    head(t, card.label, kindOf(card).word, card.isOpenable ? openButton(t, card, onOpen) : null),
    text(t, card.summary),
    ...(isSource ? impactSection(t, impact) : impactLine(t, impact)),
    ...affectedBy(t, impact?.affected),
    ...explained(t, explain),
    ...(card.kind === "file" ? fileFacts(t, card) : []),
    ...(isSource ? [] : [...section(t, "Uses", uses, "to", onPick), ...section(t, "Used by", usedBy, "from", onPick)]),
  ];
}

function impactSection(t, impact) {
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
    ...section.groups.flatMap((group) => [
      heading(t, `${group.label}  ${group.rows.length}`),
      ...group.rows.map((one) => row(one.id, iconOf(one), one.label, one.files, words(one), one.chain, (cx) => impact.onRow(one, cx))),
    ]),
    ...(section.elsewhere.length ? [
      heading(t, `Elsewhere  ${section.elsewhere.length}`),
      ...section.elsewhere.map((one) => row(`elsewhere:${one.part}`, `${ICONS}/folder.svg`, one.where, one.files, one.steps === 1 ? "directly" : `${one.steps} steps`, one.chain, (cx) => impact.onElsewhere(one, cx))),
    ] : []),
    ...(section.tests ? [heading(t, `Tests  ${plural(section.tests.files, "file")} in ${plural(section.tests.parts, "part")}`)] : []),
  ];
}

const LONGEST_CHAIN = 6;
function chainWords(chain) {
  if (chain.length <= LONGEST_CHAIN) return chain.join(" → ");
  return [...chain.slice(0, 2), `… ${chain.length - 4} more …`, ...chain.slice(-2)].join(" → ");
}

function segment(t, id, options, value, onPick) {
  return h_flex().id(id).flex_none().h(24).p(2).gap(2).rounded(6).border_1().border_color(t.border)
    .children(options.map(([key, label]) => div().id(`${id}-${key}`).h_full().px(7).flex().items_center().rounded(4).text_size(TYPE.small).cursor_pointer()
      .when(key === value, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(key !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
      .on_click((_e, cx) => onPick(key, cx))
      .child(label)));
}

function affectedBy(t, affected) {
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

function text(t, words) {
  return div().px(8).pb(4).text_size(TYPE.read).line_height(TYPE.readLine).text_color(t.muted).child(words || "No description yet.");
}

function impactLine(t, impact) {
  if (!impact) return [];
  const button = h_flex().id("details-impact").flex_none().h(24).px(8).items_center().rounded(6).border_1()
    .border_color(impact.isOn ? t.accent : t.border).text_size(TYPE.label).text_color(impact.isOn ? t.accent : t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
    .tooltip(impact.isOn ? "Hide what depends on it (i)" : "Light everything that depends on it, any number of steps away (i)")
    .on_click((_e, cx) => impact.onToggle(cx))
    .child(impact.isOn ? "Hide impact" : "Show impact");
  const rows = [h_flex().px(8).pt(4).pb(2).child(button)];
  if (!impact.isOn) return rows;
  const { counts } = impact;
  const words = !counts ? "Working out what depends on it…"
    : counts.parts === 0 ? "Nothing on the chart depends on it."
      : `${plural(counts.parts, "part")} and ${plural(counts.files, "file")} depend on it`;
  return [...rows,
    div().px(8).pt(2).text_size(TYPE.label).line_height(TYPE.labelLine).text_color(t.foreground).child(words),
    div().px(8).pb(4).text_size(TYPE.small).text_color(t.dim).child("From the imports and requests the scan found.")];
}

function openButton(t, card, onOpen) {
  return h_flex().id("details-open").flex_none().h(24).pl(8).pr(4).gap(2).items_center().rounded(6).text_size(TYPE.label).text_color(t.muted)
    .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Go inside (↵)")
    .on_click((_e, cx) => onOpen(card, cx))
    .child("Inside").child(svg(`${ICONS}/chevron-right.svg`).size(13));
}

function fileFacts(t, card) {
  return [
    div().px(8).pb(4).text_size(TYPE.small).text_color(t.dim).truncate().child(`${card.path} · ${plural(card.loc, "line")}`),
    ...card.routes.map((route) => h_flex().min_h(24).flex_none().px(8).gap(8).items_center().text_size(TYPE.label)
      .child(div().flex_none().px(5).rounded(4).bg(thin(t.accent, "26")).text_size(TYPE.small).font_semibold().text_color(t.accent).child(route.m))
      .child(div().flex_none().max_w(180).truncate().text_color(t.foreground).child(route.p))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(route.name ?? ""))),
  ];
}

function section(t, title, ends, side, onPick) {
  if (!ends.length) return [];
  return [
    heading(t, `${title}  ${ends.length}`),
    ...ends.map(({ card, line }) => h_flex().id(`${side}-${card.id}`).min_h(ROW_HEIGHT).flex_none().px(8).gap(8).items_center().rounded(7)
      .cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onPick(card, false, cx))
      .child(svg(iconOf(card)).size(13).flex_none().text_color(t.muted))
      .child(div().flex_none().max_w(170).truncate().child(card.label))
      .child(div().flex_1().min_w(0).truncate().text_size(TYPE.label).text_color(t.dim).child(line.labels.join(" · ") || plural(line.weight, "link")))),
  ];
}

// A text field's Up/Down binding takes the key before on_key_down; at the same depth the binding added last wins.
const SEARCH_CONTEXT = "ChartroomSearch";
export const SEARCH_KEYS = [
  { keystroke: "up", action: "chartroom_found_up", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "down", action: "chartroom_found_down", context: `${SEARCH_CONTEXT} > Input` },
  { keystroke: "escape", action: "chartroom_search_close", context: `${SEARCH_CONTEXT} > Input` },
];

export function searchBox({ t, field, isOpen, query, found, cursor, width, scroll, onOpen, onPick, onMove, onClose }) {
  const box = h_flex().id("search-box").key_context(SEARCH_CONTEXT).size_full().px(7).gap(6).items_center()
    .rounded(6).border_1().overflow_hidden().text_size(11.5)
    .on_mouse_down("left", stopPress)
    .child(svg(`${ICONS}/search.svg`).size(13).flex_none().text_color(t.muted));
  const popup = (trigger) => Popup.new("search", trigger).w(isOpen ? 320 : 220).flex_shrink(8).min_w(28).h(24);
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
  return popup(withField).anchor("top_left").content(foundList({ t, query, found, cursor, width, scroll, onPick }));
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

export function dropdownFrame(t, id, width) {
  return v_flex().id(id).role("list_box").w(width).mt(4).p(4).rounded(8).border_1().border_color(t.border)
    .bg(t.background).shadow_lg()
    .on_mouse_down("left", stopPress);
}
