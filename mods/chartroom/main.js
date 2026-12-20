import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Popup, VirtualListScrollHandle } from "gpui-base";
import { focused, home, layout, nextCommand, panes, props, run, settings, spaces, theme } from "herdr";
import { detailsOf } from "./model.js";
import { detailsSize, headingType } from "./layout.js";
import { chartView, detailsView, SEARCH_KEYS, searchBox } from "./chart.js";
import { isModelName } from "./models.js";
import { fromScratchWords } from "./find.js";
import { pickerRows, projectList } from "./projects.js";
import { againStrip, changedStrip, drawMenu, endedWords, firstDrawing, stepWords, updateStrip } from "./drawing.js";
import { MOD, PINNED, PICKED, FOLDED_SETTING, IMPACT_WAY_SETTING, IMPACT_DIRECT_SETTING, ASK_MODEL, find, panel, isTab, isOpen, baseName, store } from "./shared.js";
import { Charting } from "./charting.js";
import { Asking } from "./asking.js";
import { Viewport } from "./viewport.js";
import { Levels } from "./levels.js";
import { Impact } from "./impact.js";
import { Finding } from "./finding.js";
import { Picking } from "./picking.js";

const BUTTON = "chartroom-button";
const ICONS = "mods/workspace-chrome";
const READ_MS = 15000;
const MAX_VIEWS = 8;
const ZOOM_STEP = 1.2;
const CHANGED_MS = 30000;
const DETAILS_WIDTH_SETTING = "detailsWidth";
const DETAILS_HEIGHT_SETTING = "detailsHeight";
const LOW_VIEW = 700;
function location() {
  const space = spaces().find((one) => one.active);
  const f = focused();
  const pane = f?.pane ? panes().find((one) => one.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, on, space: space?.id ?? null };
}
function stored(key, fallback) {
  const text = localStorage.getItem(key);
  if (text === null) return fallback;
  try {
    return JSON.parse(text);
  } catch (error) {
    console.log(`chartroom: ${key} in localStorage is not JSON, so it starts over: ${error}`);
    return fallback;
  }
}

export default class Chartroom extends View {
  init(_props, cx) {
    if (props()?.button) return this.passFocus(cx);
    const asked = props() ?? {};
    const pinned = stored(PINNED, null) ?? (asked.tab ? asked.project : null);
    this.pinned = typeof pinned?.folder === "string" ? pinned : null;
    this.picked = stored(PICKED, []).filter((folder) => typeof folder === "string");
    this.isPicking = false;
    this.cursor = 0;
    this.charted = new Map();
    this.context = null;
    this.place = null;
    this.views = new Map();
    this.size = { width: 460, height: 600 };
    this.hasSize = false;
    Object.assign(this, { layouts: new Map(), laying: new Set(), chartVersion: 0, lastVersion: 0, zoom: null, hovered: null, aheadCount: 0 });
    Object.assign(this, { plain: new Map(), plainLaying: new Set() });
    Object.assign(this, { asks: [], asksFolder: null, waitingFor: null, shownAnswer: null, isTyping: false });
    Object.assign(this, { explanation: null, explainCount: 0, explaining: null });
    this.detailsFolded = stored(FOLDED_SETTING, false) === true;
    const size = (key) => (typeof stored(key, null) === "number" ? stored(key, null) : null);
    this.detailsDragged = { width: size(DETAILS_WIDTH_SETTING), height: size(DETAILS_HEIGHT_SETTING) };
    Object.assign(this, { resizing: null, isOnEdge: false });
    this.question = InputState.new({ placeholder: "What does it do? What breaks if it goes?" });
    this.question.on("submit", (_e, cx) => this.ask(cx));
    this.question.on("focus", (_e, cx) => {
      this.isTyping = true;
      cx.notify();
    });
    this.question.on("blur", (_e, cx) => {
      this.isTyping = false;
      cx.notify();
    });
    const model = stored(ASK_MODEL, null);
    Object.assign(this, { askModel: isModelName(model) ? model : null, isModelOpen: false, modelCursor: 0, modelList: cx.focus_handle() });
    Object.assign(this, { isDrawMenuOpen: false, drawMenuCursor: 0, drawMenuList: cx.focus_handle(), isAskingAgain: false });
    Object.assign(this, { isSearching: false, found: [], foundCursor: 0, searchIndex: null, indexedChart: null, indexing: null, levelAsked: 0 });
    this.searchField = InputState.new({ placeholder: "Search the chart" });
    this.foundScroll = VirtualListScrollHandle.new();
    this.projectScroll = VirtualListScrollHandle.new();
    this.searchField.on("change", (_e, cx) => this.searchFor(cx));
    this.searchField.on("submit", (_e, cx) => this.jumpTo(this.found[this.foundCursor], cx));
    this.searchField.on("blur", (_e, cx) => this.leaveSearch(cx));
    cx.bind_keys(SEARCH_KEYS);
    Object.assign(this, { pan: { x: 0, y: 0 }, drag: null, didDrag: false, viewSize: null, isWheeling: false, wheelCount: 0 });
    this.isCardClick = false;
    Object.assign(this, { impact: null, impactAsked: 0, impactPlaced: new WeakMap(), statusNote: "", noteCount: 0 });
    this.impactDirection = stored(IMPACT_WAY_SETTING, "usedBy") === "uses" ? "uses" : "usedBy";
    this.impactDirectOnly = stored(IMPACT_DIRECT_SETTING, false) === true;
    this.headingHeight = null;
    Object.assign(this, { levelCount: 0, litCount: 0, moveCount: 0, isEntering: false, isLitEntering: false, isMoving: false });
    this.handle = cx.focus_handle();
    Object.assign(this, { folder: null, kind: "none", chart: null, text: null, stamp: null, progress: null, log: "", isDrawing: false, focus: null, selected: null });
    this.moveTo(JSON.stringify(this.where()), this.where());
    if (asked.tab) Object.assign(this, { focus: asked.focus ?? null, selected: asked.selected ?? null });
    this.wasShown = isOpen();
    if (this.wasShown) this.refresh(cx);
    cx.timer.every(READ_MS, (cx) => {
      if (isOpen() && (this.place?.on || !this.chart || this.isDrawing || this.error)) this.refresh(cx);
    });
    this.changed = null;
    cx.timer.every(CHANGED_MS, (cx) => isOpen() && this.checkChanged(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        if ((await nextCommand()) === "focus") this.handle.focus();
        cx.notify();
      }
    });
  }

  passFocus(cx) {
    this.back = new Map();
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") run("pane.go", { direction: "down" });
        else if (/^(chartroom[.:])?full$/.test(command)) this.toggleFullSize();
      }
    });
  }

  toggleFullSize() {
    const space = spaces().find((one) => one.active);
    if (!space) return;
    const shown = space.tabs.find((tab) => tab.active);
    const ours = this.fullSizeTab(space);
    if (ours && shown?.id === ours) {
      const back = this.back.get(space.id);
      if (back && space.tabs.some((tab) => tab.id === back)) run("tab.select", { id: back });
      return;
    }
    if (shown) this.back.set(space.id, shown.id);
    if (ours) return run("tab.select", { id: ours });
    const project = { folder: space.folder, on: space.machine ?? null, label: space.name };
    run("tab.new", { space: space.id, name: "Chartroom", mod: MOD, props: { tab: true, project } });
  }

  fullSizeTab(space) {
    const tabs = new Set(space.tabs.map((tab) => tab.id));
    return panes().find((pane) => pane.mod === MOD && tabs.has(pane.tab))?.tab ?? null;
  }

  where() {
    return this.pinned ? { cwd: this.pinned.folder, on: this.pinned.on ?? null, space: null } : location();
  }

  moveTo(context, place) {
    if (this.context) this.remember();
    const view = this.views.get(context);
    this.context = context;
    this.place = place;
    this.error = "";
    this.isAskingAgain = false;
    this.watchCount = (this.watchCount ?? 0) + 1;
    this.watched = null;
    if (view) Object.assign(this, view, { isChecked: true });
    else this.isChecked = Boolean(this.chart);
  }

  remember() {
    this.views.delete(this.context);
    this.views.set(this.context, {
      folder: this.folder, kind: this.kind, chart: this.chart, text: this.text, stamp: this.stamp, progress: this.progress, log: this.log, isDrawing: this.isDrawing, focus: this.focus, selected: this.selected,
      chartVersion: this.chartVersion, layouts: this.layouts, plain: this.plain, zoom: this.zoom, pan: this.pan, changed: this.changed,
    });
    while (this.views.size > MAX_VIEWS) this.views.delete(this.views.keys().next().value);
  }

  onKey(e, cx) {
    if (this.isModelOpen || this.isDrawMenuOpen) return;
    if (this.isSearching) {
      if (this.searchKey(e.key, cx)) {
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }
    if (this.isTyping) {
      if (e.key === "escape") {
        this.handle.focus();
        cx.stop_propagation();
      }
      return;
    }
    const m = e.modifiers ?? {};
    if (m.platform || m.control || m.alt) return;
    // On an AZERTY keyboard `/` takes shift.
    const k = e.key_char === "/" ? "/" : m.shift && e.key === "u" ? "U" : e.key;
    if (this.isPicking ? this.pickerKey(k, cx) : this.chartKey(k, cx)) {
      cx.stop_propagation();
      cx.notify();
    }
  }

  searchKey(k, cx) {
    if (k === "down" || k === "up") this.moveFound(k === "down" ? 1 : -1, cx);
    else if (k === "escape") this.closeSearch(cx);
    else return false;
    return true;
  }

  moveFound(by, cx) {
    this.foundCursor = Math.max(0, Math.min(this.found.length - 1, this.foundCursor + by));
    if (this.found.length > 0) this.foundScroll.scroll_to_item(this.foundCursor);
    cx.notify();
  }

  pickerKey(k, cx) {
    const rows = pickerRows(this.projects());
    if (k === "down" || k === "up") {
      this.cursor = Math.min(rows.length - 1, Math.max(0, this.cursor + (k === "down" ? 1 : -1)));
      this.showPicked();
    } else if (k === "enter" && rows[this.cursor]) this.onRow(rows[this.cursor], cx);
    else if (k === "escape" || k === "p") this.togglePicker(cx);
    else return false;
    return true;
  }

  chartKey(k, cx) {
    const view = this.chart ? this.view(cx) : null;
    if (view && (k === "down" || k === "right" || k === "up" || k === "left")) {
      this.step(view, k === "down" || k === "right" ? 1 : -1);
      this.light(cx);
      this.explainSoon(cx);
    }
    else if (view && k === "enter") this.open(this.cardOf(view, this.selected), cx);
    else if (view && k === "backspace") this.up(cx);
    else if (view && k === "i") this.toggleImpact(cx);
    else if (k === "escape" && this.isAskingAgain) this.dropAgain(cx);
    else if (k === "escape" && this.liveImpact()) this.hideImpact(cx);
    else if (k === "escape") {
      if (!view || !this.up(cx)) {
        if (isTab()) return false;
        this.hide();
      }
    } else if (k === "p") this.togglePicker(cx);
    else if (view && k === "/") this.openSearch(cx);
    else if (k === "f" && !isTab()) this.openFullSize();
    else if (k === "u") this.draw(cx);
    else if (view && k === "U" && this.canDrawAgain()) this.askAgain(cx);
    else if (k === "s") this.stop(cx);
    else if (view && k === "a" && this.folder && !this.place?.on) this.question.focus();
    else if (view && k === "m" && this.folder && !this.place?.on) this.openModels(true, cx);
    else if (view && k === "d") this.foldDetails(!this.detailsFolded, cx);
    else if (view && k === "e") {
      if (this.explanation?.status !== "asking" && this.explanation?.status !== "done") this.explainSoon(cx, true);
    }
    else if (view?.laid && (k === "-" || k === "=" || k === "+")) this.zoomTo(this.zoomNow() * (k === "-" ? 1 / ZOOM_STEP : ZOOM_STEP), cx);
    else if (view?.laid && k === "0") this.zoomTo(null, cx);
    else return false;
    return true;
  }

  watchShown(cx) {
    const shown = isOpen();
    if (shown && !this.wasShown) {
      this.refresh(cx);
      cx.spawn(async () => this.handle.focus());
    }
    this.wasShown = shown;
  }

  render(cx) {
    const t = theme();
    if (props()?.button) return this.button(t);
    this.watchShown(cx);
    if (isOpen() && JSON.stringify(this.where()) !== this.context) this.refresh(cx);
    const view = this.chart ? this.view(cx) : null;
    const failed = this.progress?.step === "failed" && !this.isDrawing && this.chart ? endedWords(this.progress, this.log) : "";
    const error = this.error || failed;
    return v_flex().id("chartroom").track_focus(this.handle).size_full().min_h(0).bg(t.chrome).text_size(13).text_color(t.foreground)
      .on_size_change((size, cx) => this.resized(size, cx))
      .on_key_down((e, cx) => this.onKey(e, cx))
      .on_mouse_down("left", () => this.handle.focus())
      .on_mouse_move((e, cx) => this.resizeMoved(e, cx))
      .on_mouse_up("left", (_e, cx) => this.resizeEnded(cx))
      .on_hover((isHovered, cx) => !isHovered && this.resizeEnded(cx))
      .child(this.header(t, view))
      .when(Boolean(view), (el) => el.child(this.trail(t, view.level)))
      .when(Boolean(view) && this.isDrawing, (el) => el.child(updateStrip({ t, progress: this.progress, onStop: (cx) => this.stop(cx) })))
      .when(Boolean(view) && this.isAskingAgain && this.canDrawAgain(), (el) => el.child(againStrip({
        t,
        words: fromScratchWords({ name: this.chart.name, files: this.chart.files.size }),
        onDraw: (cx) => this.draw(cx, { isFresh: true }),
        onCancel: (cx) => this.dropAgain(cx),
      })))
      .when(Boolean(view) && !this.isAskingAgain && !this.isDrawing && this.isBehind(), (el) => el.child(changedStrip({ t, changed: this.changed, isOwn: this.kind === "chartroom", onUpdate: (cx) => this.draw(cx) })))
      .when(Boolean(error), (el) => el.child(div().flex_none().px(16).py(6).text_size(12).line_height("17px").text_color(t.blocked).child(error)))
      .child(this.body(t, view))
      .child(h_flex().flex_none().h(28).px(14).items_center().border_t(1).border_color(t.border).text_size(11.8).text_color(t.dim)
        .child(div().truncate().child(this.statusNote || this.hints(view))));
  }

  body(t, view) {
    if (view) return this.chartBody(t, view);
    if (this.isDrawing) return firstDrawing({ t, name: baseName(this.folder ?? this.place.cwd), progress: this.progress, onStop: (cx) => this.stop(cx) });
    return this.empty(t);
  }

  button(t) {
    const space = spaces().find((one) => one.active);
    const shown = space?.tabs.find((tab) => tab.active)?.id;
    const isOn = Boolean(space && shown && this.fullSizeTab(space) === shown);
    const isLast = find(layout(), "tabs-row")?.children?.at(-1)?.id === BUTTON;
    return h_flex().size_full().pr(isLast ? 10 : 3).items_center().justify_end().bg(t.chrome).border_b(1).border_color(t.border)
      .child(h_flex().id(BUTTON).h(26).px(8).gap(5).flex_none().items_center().rounded(6).text_size(12)
        .bg(isOn ? t.selected : t.chrome).text_color(isOn ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).cursor_pointer()
        .tooltip(isOn ? "Back to the tab before (⌥⌘F)" : `Chartroom, full size (⌥⌘F)${panel() ? " · beside the terminals: ⌥⇧⌘F" : ""}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => this.toggleFullSize())
        .child(svg(`${ICONS}/layers.svg`).size(14)).child("Chartroom"));
  }

  iconButton(t, id, icon, tip, action) {
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip).on_click(action).child(icon);
  }

  isBehind() {
    return Boolean(this.changed && (this.changed.commits > 0 || this.changed.files > 0));
  }

  header(t, view) {
    const canUpdate = Boolean(this.chart) && !this.isDrawing && !this.place?.on;
    const isOwn = this.kind === "chartroom";
    return h_flex().h(42).flex_none().pl(16).pr(8).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().flex_none().font_semibold().child("Chartroom"))
      .child(this.projectButton(t))
      .when(Boolean(view), (el) => el.child(this.search(t)))
      .child(div().flex_1())
      .when(this.isReading && Boolean(this.chart), (el) => el.child(svg(`${ICONS}/spinner.svg`).size(13).flex_none().text_color(t.muted).spin(900)))
      .when(canUpdate, (el) => el.child(this.updateButton(t, isOwn)))
      .when(!isTab() && Boolean(this.place?.cwd), (el) => el.child(this.iconButton(t, "full-size", svg(`${ICONS}/square.svg`).size(13), "Full size, in a tab of its own (f)", () => this.openFullSize())))
      .when(!isTab(), (el) => el.child(this.iconButton(t, "hide", svg(`${ICONS}/x.svg`).size(14), "Close (esc)", () => this.hide())));
  }

  updateButton(t, isOwn) {
    const isBehind = this.isBehind();
    const update = h_flex().id("redraw").flex_none().h_full().px(8).gap(5).items_center().rounded(6).when(isOwn, (el) => el.rounded_r(0))
      .text_color(isBehind ? t.accent : t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .tooltip(isOwn ? "Update the chart with your Claude: only what changed (u)" : "Draw the chart with your Claude (u)")
      .on_click((_e, cx) => this.draw(cx))
      .child(div().text_size(14).child("↻")).child(isOwn ? "Update" : "Draw");
    return h_flex().flex_none().h(26).items_center().rounded(6).text_size(12)
      .when(isBehind, (el) => el.border_1().border_color(t.accent))
      .child(update)
      .when(isOwn, (el) => el.child(drawMenu({
        t,
        isOpen: this.isDrawMenuOpen,
        cursor: this.drawMenuCursor,
        list: this.drawMenuList,
        onOpen: (isOpen, cx) => this.openDrawMenu(isOpen, cx),
        onPick: (id, cx) => this.pickDrawWay(id, cx),
        onKey: (e, cx) => this.drawMenuKey(e, cx),
      })));
  }

  search(t) {
    return searchBox({
      t,
      field: this.searchField,
      isOpen: this.isSearching,
      query: this.searchField.value(),
      found: this.found,
      cursor: this.foundCursor,
      width: Math.max(220, Math.min(420, this.size.width - 32)),
      scroll: this.foundScroll,
      onOpen: (cx) => this.openSearch(cx),
      onPick: (one, cx) => this.jumpTo(one, cx),
      onMove: (by, cx) => this.moveFound(by, cx),
      onClose: (cx) => this.closeSearch(cx),
    });
  }

  projectButton(t) {
    const label = this.chart?.name ?? (this.place?.cwd ? baseName(this.place.cwd) : "No project");
    const tip = this.pinned ? `Charting ${this.pinned.folder}: pick another (p)` : "Charting the focused space's project: pick another (p)";
    const button = h_flex().id("project").min_w(0).max_w(220).h(24).px(6).gap(4).items_center().rounded(6).border_1()
      .border_color(this.isPicking ? t.accent : t.border).text_size(11.5).text_color(this.isPicking ? t.foreground : t.muted).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => this.togglePicker(cx))
      .when(Boolean(this.pinned), (el) => el.child(svg(`${ICONS}/pin.svg`).size(11).flex_none()))
      .child(div().min_w(0).truncate().child(label))
      .child(svg(`${ICONS}/chevron-down.svg`).size(11).flex_none());
    return Popup.new("project-list", button).flex_shrink_1().min_w(0).max_w(220).anchor("top_left").when(this.isPicking, (el) => el.content(this.picker(t)));
  }

  picker(t) {
    const followed = location().cwd;
    return projectList({
      t,
      projects: this.projects(),
      cursor: this.cursor,
      charted: this.charted,
      pinned: this.pinned,
      focused: followed ? baseName(followed) : null,
      home: home(),
      width: Math.max(260, Math.min(440, this.size.width - 32)),
      scroll: this.projectScroll,
      onRow: (row, cx) => this.onRow(row, cx),
      onClose: (cx) => this.isPicking && this.togglePicker(cx),
    });
  }

  trail(t, level) {
    const steps = level.trail;
    const crumbs = steps.flatMap((step, index) => {
      const isHere = index === steps.length - 1;
      const crumb = div().id(`trail-${index}`).min_w(0).truncate().px(4).py(1).rounded(5)
        .when(isHere, (el) => el.flex_1().font_medium().text_color(t.foreground))
        .when(!isHere, (el) => el.flex_none().max_w(120).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.goTo(step.part, cx)))
        .child(step.label);
      return index === 0 ? [crumb] : [svg(`${ICONS}/chevron-right.svg`).size(11).flex_none().text_color(t.dim), crumb];
    });
    return h_flex().h(34).flex_none().min_w(0).px(10).gap(4).items_center().border_b(1).border_color(t.border).text_size(12)
      .when(level.focus !== null, (el) => el.child(this.iconButton(t, "up", svg(`${ICONS}/chevron-left.svg`).size(14), "Up a level (⌫)", (_e, cx) => this.up(cx))))
      .children(crumbs)
      .when(Boolean(this.memo?.laid?.lines), (el) => el.child(this.zoomControls(t)))
      .child(this.detailsToggle(t));
  }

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
    const explain = { record: this.explanation?.card === this.selected ? this.explanation : null, onExplain: (cx) => this.explainSoon(cx, true) };
    const aside = detailsView({ t, details, level: view.level, chart: this.chart, onPick, onOpen: (card, cx) => this.open(card, cx), ask: this.askView(), explain, impact: details ? this.impactAsk(details.card, view.level) : null });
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
          .child(this.canvas(t, view))))
      .when(isWide && !this.detailsFolded, (el) => el.child(div().flex_none().relative().w(this.detailsShown(true)).h_full().border_l(1).border_color(t.border)
        .child(aside).child(this.edge(t, true))))
      .when(!isWide && !this.detailsFolded, (el) => el.child(div().flex_none().relative().h(this.detailsShown(false)).border_t(1).border_color(t.border)
        .child(aside).child(this.edge(t, false))));
  }

  detailsShown(isWide, isLive = true) {
    const live = isLive && this.resizing?.isWide === isWide ? this.resizing.size : null;
    return detailsSize({ isWide, panel: this.size, dragged: live ?? this.detailsDragged[isWide ? "width" : "height"] });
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
    this.moving(cx);
    cx.notify();
  }

  canvas(t, view) {
    if (!this.hasSize) return div();
    if (!view.laid) return h_flex().px(16).py(14).gap(8).items_center().text_size(12).text_color(t.dim)
      .child(svg(`${ICONS}/spinner.svg`).size(12).text_color(t.muted).spin(900)).child("Laying the chart out…");
    if (!view.laid.cards.length) return div().px(16).py(12).text_size(12).text_color(t.dim).child("Nothing on this level.");
    const motion = { levelKey: `${this.levelCount}`, isEntering: this.isEntering, isLitEntering: this.isLitEntering, isMoving: this.isMoving };
    return v_flex()
      .when(Boolean(view.note), (el) => el.child(div().px(16).pt(8).text_size(11.5).text_color(t.dim).child(view.note)))
      .child(chartView({ t, laid: view.laid, selected: this.selected, hovered: this.hovered, lighted: this.lighted(), impact: this.impactHere(view.level), isInstant: this.isWheeling, onPick: (card, isOpening, cx) => this.pickOnChart(card, isOpening, cx), onHover: (id, isHovered, cx) => this.hover(id, isHovered, cx), ...motion }));
  }

  heading(t, level) {
    const part = level.focus === null ? null : this.chart.nodes.get(level.focus);
    const cards = level.inside.length + level.outside.length;
    const kind = part ? `${part.kind === "external" ? "outside service" : part.kind ?? "part"} · ${cards} cards` : `the whole app · ${cards} cards`;
    const isLow = (this.viewSize?.height ?? this.size.height) < LOW_VIEW;
    const sizes = headingType(this.zoomNow(), isLow);
    const room = Math.max(this.chartWidth(), this.memo?.laid?.width ?? 0) - 56;
    return v_flex().id("heading").on_size_change((size, cx) => this.headingSized(size, cx)).w(Math.min(sizes.width, room)).px(sizes.padX).pt(sizes.padTop).pb(sizes.padBottom).gap(sizes.gap)
      .child(div().text_size(sizes.kind).text_color(t.muted).child(kind))
      .child(div().text_size(sizes.name).font_semibold().text_color(t.foreground).child(part?.label ?? this.chart.name))
      .when(Boolean(part?.summary ?? this.chart.summary), (el) => el.child(div().text_size(sizes.summary).line_height(`${sizes.summaryLine}px`).text_color(t.muted)
        .when(sizes.summaryMax !== null, (text) => text.max_h(sizes.summaryMax).overflow_hidden()).child(part?.summary ?? this.chart.summary)));
  }

  zoomControls(t) {
    const button = (id, child, tip, action) => div().id(id).h(22).min_w(22).px(5).flex().items_center().justify_center().rounded(5).text_size(12).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(tip).on_click(action).child(child);
    return h_flex().flex_none().gap(1).items_center()
      .child(button("zoom-out", "−", "Zoom out (−)", (_e, cx) => this.zoomTo(this.zoomNow() / ZOOM_STEP, cx)))
      .child(button("zoom-fit", `${Math.round(this.zoomNow() * 100)}%`, "Fit the width (0)", (_e, cx) => this.zoomTo(null, cx)))
      .child(button("zoom-in", "+", "Zoom in (+)", (_e, cx) => this.zoomTo(this.zoomNow() * ZOOM_STEP, cx)));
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
        .when(!this.place.on, (el) => el.child(button("draw", ended ? "Try again" : "Draw the chart", true, (_e, cx) => this.draw(cx))))
        .child(button("pick", "Pick another project", false, (_e, cx) => this.togglePicker(cx))))
      .when(Boolean(this.place.on), (el) => el.child(div().text_size(11.5).text_color(t.dim).child("Drawing a chart needs the project on this computer.")));
  }

  hints(view) {
    if (this.isPicking) return "↑↓ pick  ·  ↵ chart it  ·  esc close";
    if (view && this.isSearching) return "↑↓ pick  ·  ↵ go there  ·  esc close";
    if (view && this.isModelOpen) return "↑↓ pick  ·  ↵ ask on it  ·  esc back";
    if (view && this.isDrawMenuOpen) return "↑↓ pick  ·  ↵ do it  ·  esc back";
    const close = isTab() ? [] : ["esc close"];
    if (this.isDrawing && !view) return [stepWords(this.progress), "s stop", ...close].join("  ·  ");
    if (!view) return [this.place?.cwd && !this.place.on ? "u draw" : "", "p project", ...close].filter(Boolean).join("  ·  ");
    const card = this.cardOf(view, this.selected);
    const keys = ["↑↓ pick", "/ search"];
    if (this.liveImpact()) keys.push("i impact off");
    else if (card) keys.push("i impact");
    if (card?.isOpenable) keys.push("↵ inside");
    if (view.level.focus !== null) keys.push("⌫ up");
    if (view.laid?.lines) keys.push("−+ zoom");
    if (this.folder && !this.place?.on) keys.push("a ask", "m model", "e explain");
    keys.push(`d details ${this.detailsFolded ? "off" : "on"}`);
    keys.push("p project", this.isDrawing ? "s stop" : "u update");
    const isAsking = this.isAskingAgain && this.canDrawAgain();
    if (this.canDrawAgain()) keys.push(isAsking ? "esc not now" : "⇧U draw again");
    if (!isTab()) keys.push("f full size");
    return [...keys, ...(isAsking ? [] : close)].join("  ·  ");
  }
}

for (const mixin of [Charting, Asking, Viewport, Levels, Impact, Finding, Picking]) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) {
    if (name !== "constructor") Object.defineProperty(Chartroom.prototype, name, Object.getOwnPropertyDescriptor(mixin.prototype, name));
  }
}
