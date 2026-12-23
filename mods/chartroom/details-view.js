import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { settings } from "herdr";
import { detailsOf } from "./level-model.js";
import { detailsSize, headingType } from "./layout.js";
import { chartView } from "./chart.js";
import { detailsView } from "./details.js";
import { endedWords } from "./drawing.js";
import { isUnfinished } from "./drawing-model.js";
import { ICONS, ZOOM_STEP, DETAILS_WIDTH_SETTING, DETAILS_HEIGHT_SETTING, isTab, baseName, store } from "./shared.js";

const LOW_VIEW = 700;
const LOW_DETAILS = 320;

export class DetailsView {
  detailsToggle(t) {
    const isShown = !this.detailsFolded;
    return div().id("details-toggle").flex_none().size(24).flex().items_center().justify_center().rounded(6).cursor_pointer()
      .bg(isShown ? t.selected : t.chrome).text_color(isShown ? t.foreground : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(isShown ? "Fold the details away (d)" : "Show the details (d)")
      .on_click((_e, cx) => this.foldDetails(isShown, cx))
      .child(svg(`${ICONS}/${this.isWide() ? "panel-right" : "panel-left"}.svg`).size(14));
  }

  chartBody(t, view) {
    const details = this.selected ? detailsOf(view.level, this.selected) : null;
    const isWide = this.isWide();
    const onPick = (card, isOpening, cx) => this.pick(card, isOpening, cx);
    const explain = { canExplain: Boolean(this.folder) && !this.place?.on, record: this.explanation?.card === this.selected ? this.explanation : null, isArriving: Boolean(this.selected) && this.arriving?.key === this.selected, onExplain: (cx) => this.explainSoon(cx, true), onStop: (cx) => this.stopExplaining(cx) };
    const onEdit = details?.card.kind === "file" && this.editorPlace() ? (line, cx) => this.openFile(details.card, line, cx) : null;
    const aside = detailsView({ t, details, level: view.level, chart: this.chart, onPick, onOpen: (card, cx) => this.open(card, cx), ask: this.askView(), explain, impact: details ? this.impactAsk(details.card, view.level) : null, onEdit });
    const body = isWide ? h_flex() : v_flex();
    const isDragging = Boolean(this.drag && this.didDrag);
    return body.flex_1().min_h(0).min_w(0)
      .child(div().id("chart").flex_1().h_full().min_h(0).min_w(0).relative().overflow_hidden()
        .when(Boolean(view.laid) && isDragging, (el) => el.cursor_grabbing())
        .when(Boolean(view.laid) && !isDragging, (el) => el.cursor_grab())
        .on_size_change((size, cx) => {
          this.viewSize = this.unzoomed(size);
          cx.notify();
        })
        .on_scroll_wheel((e, cx) => this.wheel(e, cx))
        .on_mouse_down("left", (e) => this.pressed(e))
        .on_mouse_move((e, cx) => this.dragged(e, cx))
        .on_mouse_up("left", (_e, cx) => this.released(cx))
        .on_click((_e, cx) => this.clickedChart(cx))
        .on_hover((isHovered, cx) => !isHovered && this.released(cx))
        .child(v_flex().absolute().left(-this.pan.x).top(-this.pan.y)
          .when(isWide && Boolean(view.laid), (el) => el.child(this.heading(t, view.level)))
          .child(this.canvas(t, view)))
        .when(Boolean(view.laid?.lines), (el) => el.child(this.zoomControls(t))))
      .when(isWide && !this.detailsFolded, (el) => el.child(div().flex_none().relative().w(this.detailsShown(true)).h_full().border_l(1).border_color(t.border)
        .child(aside).child(this.edge(t, true))))
      .when(!isWide && !this.detailsFolded, (el) => el.child(div().flex_none().relative().h(this.detailsShown(false)).border_t(1).border_color(t.border)
        .child(aside).child(this.edge(t, false))));
  }

  detailsShown(isWide, isLive = true) {
    const live = isLive && this.resizing?.isWide === isWide ? this.resizing.size : null;
    return detailsSize({ isWide, panel: this.size, dragged: live ?? this.detailsDragged[isWide ? "width" : "height"] });
  }

  isLow() {
    return !this.isWide() && this.detailsShown(false) < LOW_DETAILS;
  }

  edge(t, isWide) {
    const isLit = this.isOnEdge || Boolean(this.resizing);
    const line = isWide ? div().absolute().top(0).bottom(0).left(2).w(1) : div().absolute().left(0).right(0).top(2).h(1);
    return div().id("details-edge").absolute()
      .when(isWide, (el) => el.top(0).bottom(0).left(-3).w(6).cursor_col_resize())
      .when(!isWide, (el) => el.left(0).right(0).top(-3).h(6).cursor_row_resize())
      .on_hover((isHovered, cx) => {
        this.isOnEdge = isHovered;
        cx.notify();
      })
      .on_mouse_down("left", (e, cx) => this.resizeStarted(e, isWide, cx))
      .when(isLit, (el) => el.child(line.bg(t.accent)));
  }

  resizeStarted(e, isWide, cx) {
    cx.stop_propagation();
    const key = isWide ? "width" : "height";
    if (e.click_count === 2) {
      this.resizing = null;
      this.keepDetailsSize(key, null, cx);
      return;
    }
    this.resizing = { isWide, from: isWide ? e.position.x : e.position.y, start: this.detailsShown(isWide, false), size: this.detailsShown(isWide, false) };
    cx.notify();
  }

  resizeMoved(e, cx) {
    if (!this.resizing) return;
    const { isWide, from, start } = this.resizing;
    const zoom = Number(settings()?.zoom) || 1;
    const by = ((isWide ? e.position.x : e.position.y) - from) / zoom;
    this.resizing.size = detailsSize({ isWide, panel: this.size, dragged: start - by });
    this.fitQuestion();
    cx.notify();
  }

  resizeEnded(cx) {
    if (!this.resizing) return;
    const { isWide, size } = this.resizing;
    this.resizing = null;
    this.keepDetailsSize(isWide ? "width" : "height", size, cx);
  }

  keepDetailsSize(key, size, cx) {
    this.detailsDragged[key] = size;
    store(key === "width" ? DETAILS_WIDTH_SETTING : DETAILS_HEIGHT_SETTING, size);
    this.fitQuestion();
    this.moving(cx);
    cx.notify();
  }

  canvas(t, view) {
    if (!this.hasSize) return div();
    if (!view.laid) return h_flex().px(16).py(14).gap(8).items_center().text_size(12).text_color(t.dim)
      .child(svg(`${ICONS}/spinner.svg`).size(12).text_color(t.muted).spin(900)).child("Laying the chart out…");
    if (!view.laid.cards.length) return div().px(16).py(12).text_size(12).text_color(t.dim).child("Nothing on this level.");
    const motion = { levelKey: `${this.levelCount}`, fade: this.levelFade, isEntering: this.isEntering, isLitEntering: this.isLitEntering, isMoving: this.isMoving };
    return v_flex().when(Boolean(this.dive), (el) => el.absolute().left(0).top(this.dive.top))
      .when(Boolean(view.note), (el) => el.child(div().px(16).pt(8).text_size(11.5).text_color(t.dim).child(view.note)))
      .child(chartView({ t, laid: this.laidOnTheWay(view.laid), selected: this.selected, hovered: this.dive ? null : this.hovered, lighted: this.lighted(), reading: this.cardsRead(), news: this.cardsWithNews(), impact: this.impactHere(view.level), isInstant: this.isWheeling || Boolean(this.dive), onPick: (card, isOpening, cx) => this.pickOnChart(card, isOpening, cx), onHover: (id, isHovered, cx) => this.hover(id, isHovered, cx), ...motion }));
  }

  heading(t, level) {
    const part = level.focus === null ? null : this.chart.nodes.get(level.focus);
    const cards = level.inside.length + level.outside.length;
    const kind = part ? `${part.kind === "external" ? "outside service" : part.kind ?? "part"} · ${cards} cards` : `the whole app · ${cards} cards`;
    const isLow = (this.viewSize?.height ?? this.size.height) < LOW_VIEW;
    const sizes = headingType(this.zoomNow(), isLow);
    const grown = this.dive ? this.zoomNow() / this.dive.far : 1;
    const room = (Math.max(this.chartWidth(), (this.memo?.laid?.width ?? 0) / grown) - 56) * grown;
    return v_flex().id("heading").on_size_change((size, cx) => this.headingSized(size, cx)).w(Math.min(sizes.width, room)).px(sizes.padX).pt(sizes.padTop).pb(sizes.padBottom).gap(sizes.gap)
      .child(div().text_size(sizes.kind).text_color(t.muted).child(kind))
      .child(div().text_size(sizes.name).font_semibold().text_color(t.foreground).child(part?.label ?? this.chart.name))
      .when(Boolean(part?.summary ?? this.chart.summary), (el) => el.child(div().text_size(sizes.summary).line_height(`${sizes.summaryLine}px`).text_color(t.muted)
        .when(sizes.summaryMax !== null, (text) => text.max_h(sizes.summaryMax).overflow_hidden()).child(part?.summary ?? this.chart.summary)));
  }

  zoomControls(t) {
    const button = (id, width, child, tip, action) => div().id(id).h(22).min_w(width).px(5).flex().items_center().justify_center().rounded(5).text_size(12).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(tip).on_click(action).child(child);
    return h_flex().id("zoom").absolute().right(12).bottom(12).p(2).gap(1).items_center().rounded(8).border_1().border_color(t.border).bg(t.background).shadow_md().cursor_default()
      .on_mouse_down("left", (_e, cx) => {
        this.handle.focus();
        cx.stop_propagation();
      })
      .child(button("zoom-out", 22, "−", "Zoom out (−)", (_e, cx) => this.zoomTo(this.zoomNow() / ZOOM_STEP, cx)))
      .child(button("zoom-fit", 42, `${Math.round(this.zoomNow() * 100)}%`, "Fit the width (0)", (_e, cx) => this.zoomTo(null, cx)))
      .child(button("zoom-in", 22, "+", "Zoom in (+)", (_e, cx) => this.zoomTo(this.zoomNow() * ZOOM_STEP, cx)));
  }

  empty(t) {
    const note = (words) => div().flex_1().min_h(0).px(16).py(12).text_size(12).text_color(t.dim).child(words);
    if (!this.place?.cwd) return note("No folder to chart: focus a terminal in a project, or pick one (p).");
    if (!this.isChecked) return note("Looking for a chart…");
    const ended = this.isDrawing ? "" : endedWords(this.progress, this.log);
    const button = (id, label, isSolid, action) => div().id(id).h(32).px(14).flex().items_center().rounded(8).text_size(12).cursor_pointer()
      .when(isSolid, (el) => el.bg(t.solid).text_color(t.solid_foreground))
      .when(!isSolid, (el) => el.border_1().border_color(t.border).text_color(t.foreground).hover((s) => s.bg(t.hover)))
      .on_click(action).child(label);
    return v_flex().flex_1().min_h(0).px(16).py(14).gap(10)
      .child(div().font_medium().child(`No chart of ${baseName(this.folder ?? this.place.cwd)} yet`))
      .when(Boolean(ended), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.blocked).child(ended)))
      .child(div().text_size(12).line_height("17px").text_color(t.muted)
        .child("The Chartroom reads the code and asks your own Claude to name the app's parts and describe every file. It runs in the background on your subscription and takes a few minutes; the only thing it adds to the project is a .chartroom folder that keeps itself out of git."))
      .child(h_flex().gap(8)
        .when(!this.place.on, (el) => el.child(button("draw", this.isStarting ? "Starting…" : ended ? "Try again" : "Draw the chart", true, (_e, cx) => this.draw(cx))))
        .child(button("pick", "Pick another project", false, (_e, cx) => this.togglePicker(cx))))
      .when(Boolean(this.place.on), (el) => el.child(div().text_size(11.5).text_color(t.dim).child("Drawing a chart needs the project on this computer.")));
  }

  hints(view) {
    if (this.isPicking) return "↑↓ pick  ·  ↵ chart it  ·  esc close";
    if (view && this.isSearching) return "↑↓ pick  ·  ↵ go there  ·  esc close";
    if (view && this.isModelOpen) return "↑↓ pick  ·  ↵ ask on it  ·  esc back";
    if (view && this.isDrawMenuOpen) return "↑↓ pick  ·  ↵ do it  ·  esc back";
    const close = isTab() ? [] : ["esc close"];
    if (this.isDrawing && !view) return ["s stop", ...(this.chart ? ["esc see the chart"] : close)].join("  ·  ");
    if (this.big && !view) return "↵ draw it  ·  esc not now  ·  p project";
    if (!view) return [this.place?.cwd && !this.place.on ? (isUnfinished(this.progress) ? "u go on" : "u draw") : "", "p project", ...close].filter(Boolean).join("  ·  ");
    const card = this.cardOf(view, this.selected);
    const keys = ["↑↓ pick", "/ search"];
    if (this.liveImpact()) keys.push("i impact off");
    else if (card) keys.push("i impact");
    if (card?.isOpenable) keys.push("↵ inside");
    if (card?.kind === "file" && this.editorPlace()) keys.push("o open");
    if (view.level.focus !== null) keys.push("⌫ up");
    if (view.laid?.lines) keys.push("−+ zoom");
    if (this.folder && !this.place?.on) keys.push("a ask", "m model", "e explain");
    keys.push(`d details ${this.detailsFolded ? "off" : "on"}`);
    keys.push("p project", this.isDrawing ? "s stop" : "u update");
    const isAsking = this.isAskingAgain && this.canDrawAgain();
    if (this.isDrawnOver()) keys.push("⇧U see the drawing");
    if (this.canDrawAgain()) keys.push(isAsking ? "esc not now" : "⇧U draw again");
    if (!isTab()) keys.push("f full size");
    return [...keys, ...(isAsking ? [] : close)].join("  ·  ");
  }
}
