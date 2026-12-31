import { View, div } from "gpui-kit";
import { v_flex, InputState, ScrollHandle, TextareaState, VirtualListScrollHandle } from "gpui-base";
import { nextCommand, panes, props, run, spaces, theme } from "herdr";
import { SEARCH_KEYS } from "./search-box.js";
import { ASK_KEYS } from "./asking-view.js";
import { isModelName } from "./models.js";
import { fromScratchWords } from "./find.js";
import { againStrip, behindStrip, updateStrip } from "./drawing.js";
import { undescribedIn } from "./drawing-model.js";
import { NO_ROW } from "./dropdown.js";
import { MOD, PINNED, PICKED, FOLDED_SETTING, DETAILS_WIDTH_SETTING, DETAILS_HEIGHT_SETTING, IMPACT_WAY_SETTING, IMPACT_DIRECT_SETTING, ASK_MODEL, canDrawIn, isHalfRead, isOpen, location } from "./shared.js";
import { Charting } from "./charting.js";
import { Asking } from "./asking.js";
import { Viewport } from "./viewport.js";
import { Levels } from "./levels.js";
import { Dive } from "./dive.js";
import { LineBuilding } from "./line-building.js";
import { Impact } from "./impact.js";
import { Changes } from "./changes.js";
import { Finding } from "./finding.js";
import { NO_STEPS } from "./steps-model.js";
import { Home, lastTold, tellOpened } from "./home.js";
import { hasButton, Lookout } from "./lookout.js";
import { Picking } from "./picking.js";
import { Editing } from "./editing.js";
import { Saving, SHOW_PICTURE, showPicture } from "./saving.js";
import { PageSaving } from "./page-saving.js";
import { pageStrip, savingStrip } from "./saving-view.js";
import { Keys } from "./keys.js";
import { keysStrip } from "./keys-view.js";
import { HeaderView } from "./header-view.js";
import { DetailsView } from "./details-view.js";
import { boxRowsIn } from "./ui-kit.js";

const READ_MS = 15000;
const MAX_VIEWS = 8;
const CHANGED_MS = 30000;
const DRAWING_MS = 5000;
const ASKS_MS = 3000;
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
    Object.assign(this, { seen: new Map(), reads: new Map() });
    this.size = { width: 460, height: 600 };
    this.hasSize = false;
    Object.assign(this, { layouts: new Map(), laying: new Set(), layAlone: new Set(), chartVersion: 0, lastVersion: 0, zoom: null, hovered: null, aheadCount: 0 });
    Object.assign(this, { plain: new Map(), plainLaying: new Set() });
    Object.assign(this, { asks: [], asksFolder: null, asksOn: null, waitingFor: null, shownAnswer: null, replying: null, isTyping: false });
    Object.assign(this, { explanation: null, explainCount: 0, asked: null, arriving: null, questionRows: 0 });
    this.detailsFolded = stored(FOLDED_SETTING, false) === true;
    const size = (key) => (typeof stored(key, null) === "number" ? stored(key, null) : null);
    this.detailsDragged = { width: size(DETAILS_WIDTH_SETTING), height: size(DETAILS_HEIGHT_SETTING) };
    Object.assign(this, { resizing: null, isOnEdge: false, boxRows: boxRowsIn(Infinity) });
    this.question = TextareaState.new({ placeholder: "Ask your Claude about it" });
    this.fitQuestion();
    this.question.on("change", (_e, cx) => cx.notify());
    this.question.on("submit", (e, cx) => this.submitted(e, cx));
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
    Object.assign(this, { isDrawMenuOpen: false, drawMenuCursor: NO_ROW, drawMenuList: cx.focus_handle(), isAskingAgain: false, big: null, partsShownOf: null, isOldChartShown: false });
    Object.assign(this, { isSearching: false, found: [], foundCursor: 0, searchIndex: null, indexedChart: null, indexing: null, levelAsked: 0 });
    this.searchField = InputState.new({ placeholder: "Search the chart" });
    this.foundScroll = VirtualListScrollHandle.new();
    this.projectScroll = VirtualListScrollHandle.new();
    this.detailsScroll = ScrollHandle.new();
    this.homeScroll = ScrollHandle.new();
    Object.assign(this, { isHome: !asked.isDirect, homeAt: null, homeError: "", homeFound: new Map(), homeChecks: new Map(), homeKey: null, opening: null, drawFor: null, toldAt: lastTold() });
    this.searchField.on("change", (_e, cx) => this.searchFor(cx));
    this.searchField.on("submit", (_e, cx) => this.jumpTo(this.found[this.foundCursor], cx));
    this.searchField.on("blur", (_e, cx) => this.leaveSearch(cx));
    cx.bind_keys([...SEARCH_KEYS, ...ASK_KEYS]);
    Object.assign(this, { pan: { x: 0, y: 0 }, drag: null, didDrag: false, shownCard: null, viewSize: null, isWheeling: false, wheelCount: 0 });
    this.isCardClick = false;
    Object.assign(this, { impact: null, impactAsked: 0, impactPlaced: new WeakMap(), statusNote: "", noteCount: 0, isKeysOpen: false });
    this.impactDirection = stored(IMPACT_WAY_SETTING, "usedBy") === "uses" ? "uses" : "usedBy";
    this.impactDirectOnly = stored(IMPACT_DIRECT_SETTING, false) === true;
    this.headingHeight = null;
    Object.assign(this, { isOpeningFile: false, isSavingPicture: false, pageAsked: null, savingPage: null, isSaveMenuOpen: false, saveMenuCursor: NO_ROW, saveMenuList: cx.focus_handle() });
    Object.assign(this, { levelCount: 0, litCount: 0, moveCount: 0, foldCount: 0, clicked: null, isEntering: false, isLitEntering: false, isMoving: false, dive: null, linesShown: new Map(), linesWanted: new Map(), lineViews: new Map(), areLinesBuilding: false });
    this.handle = cx.focus_handle();
    Object.assign(this, { folder: null, kind: "none", chart: null, text: null, stamp: null, progress: null, log: "", isDrawing: false, focus: null, selected: null, steps: NO_STEPS, isSeen: false, chartOn: null });
    this.moveTo(JSON.stringify(this.where()), this.where());
    if (asked.tab) Object.assign(this, { focus: asked.focus ?? null, selected: asked.selected ?? null });
    this.joinLookout(asked, cx);
    this.wasShown = isOpen();
    if (this.wasShown) this.refresh(cx);
    cx.timer.every(READ_MS, (cx) => {
      if (isOpen() && (this.place?.on || !this.chart || this.isDrawing || this.error)) this.refresh(cx);
    });
    cx.timer.every(DRAWING_MS, (cx) => this.checkDrawings(cx));
    cx.timer.every(ASKS_MS, (cx) => this.hearAsks(cx));
    this.changed = null;
    cx.timer.every(CHANGED_MS, (cx) => isOpen() && this.checkChanged(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") (this.openMenu() ?? this.handle).focus();
        else if (!hasButton()) this.heardReady(command);
        cx.notify();
      }
    });
  }

  passFocus(cx) {
    this.back = new Map();
    this.keepLookout(cx);
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") run("pane.go", { direction: "down" });
        else if (/^(chartroom[.:])?full$/.test(command)) this.toggleFullSize();
        else if (command.replace(/^chartroom[.:]/, "") === SHOW_PICTURE) showPicture();
        else this.heardReady(command);
      }
    });
  }

  toggleFullSize() {
    const space = spaces().find((one) => one.active);
    if (!space) return;
    const shown = space.tabs.find((tab) => tab.active);
    const ours = this.fullSizeTab(space);
    if (ours && shown?.id === ours) {
      const back = this.tabBefore(space);
      if (back) run("tab.select", { id: back });
      return;
    }
    if (shown) this.back.set(space.id, shown.id);
    if (ours) {
      tellOpened(space);
      return run("tab.select", { id: ours });
    }
    const project = { folder: space.folder, on: space.machine ?? null, label: space.name };
    run("tab.new", { space: space.id, name: "Chartroom", mod: MOD, props: { tab: true, space: space.id, project } });
  }

  tabBefore(space) {
    const back = this.back.get(space.id);
    return space.tabs.some((tab) => tab.id === back) ? back : null;
  }

  fullSizeTab(space) {
    const tabs = new Set(space.tabs.map((tab) => tab.id));
    return panes().find((pane) => pane.mod === MOD && tabs.has(pane.tab))?.tab ?? null;
  }

  where() {
    return this.pinned ? { cwd: this.pinned.folder, on: this.pinned.on ?? null, space: null } : location();
  }

  openMenu() {
    const menus = [[this.isDrawMenuOpen, this.drawMenuList], [this.isSaveMenuOpen, this.saveMenuList], [this.isModelOpen, this.modelList]];
    return menus.find(([isOpen]) => isOpen)?.[1];
  }

  closeMenus() {
    Object.assign(this, { isDrawMenuOpen: false, isSaveMenuOpen: false, isModelOpen: false });
  }

  leaveMenus(cx) {
    const menu = this.openMenu();
    this.closeMenus();
    this.takeKeysFrom(menu, cx);
  }

  takeKeysFrom(menu, cx) {
    if (!menu || this.openMenu()) return;
    cx.spawn(async () => {
      if (menu.is_focused()) this.handle.focus();
    });
  }

  isSameProject({ cwd, on }, view) {
    const isInside = on === this.chartOn && `${cwd}/`.startsWith(`${this.folder}/`);
    return isInside && (!view || view.folder === this.folder);
  }

  moveTo(context, place) {
    this.endDive();
    this.keepSeen();
    // A chart that is only left in view stays the one of the place it was read for.
    const own = this.isLeaving ? this.leftFrom : this.context;
    if (own && !isHalfRead(this)) this.remember(own);
    else this.views.delete(own);
    const view = this.views.get(context);
    if (!this.isSameProject(place, view)) this.closeMenus();
    this.context = context;
    this.place = place;
    this.noteReads();
    if (this.aim && ![context, this.opening, this.drawFor].includes(this.aim.context)) this.aim = null;
    this.error = "";
    this.isAskingAgain = false;
    this.pageAsked = null;
    this.isSaveMenuOpen = false;
    this.big = null;
    this.isOldChartShown = false;
    this.shownCard = null;
    this.watchCount = (this.watchCount ?? 0) + 1;
    this.watched = null;
    if (view) {
      const { room, ...rest } = view;
      Object.assign(this, rest, { isChecked: true });
      this.backInRoom(view);
    } else Object.assign(this, { isChecked: Boolean(this.chart), isLeaving: true, leftFrom: own });
  }

  viewNow() {
    return {
      folder: this.folder, kind: this.kind, chart: this.chart, text: this.text, stamp: this.stamp, progress: this.progress, log: this.log, isDrawing: this.isDrawing, focus: this.focus, selected: this.selected, steps: this.steps, isSeen: this.isSeen, chartOn: this.chartOn, isLeaving: false,
      chartVersion: this.chartVersion, layouts: this.layouts, plain: this.plain, zoom: this.zoom, pan: this.pan, room: this.roomNow(), changed: this.changed,
    };
  }

  remember(context) {
    this.views.delete(context);
    this.views.set(context, this.viewNow());
    while (this.views.size > MAX_VIEWS) this.views.delete(this.views.keys().next().value);
  }

  watchShown(cx) {
    const shown = isOpen();
    if (shown && !this.wasShown) {
      this.goHome(cx);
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
    this.watchHome(cx);
    this.watchGoal(cx);
    if (this.chart && !this.isHome) this.followDive();
    const view = this.chart && !this.isHome && !this.isChartHidden() ? this.view(cx) : null;
    if (!view) this.leaveMenus(cx);
    if (view && !this.goal) this.isSeen = true;
    const error = this.isHome ? "" : this.error || this.lastDrawing();
    return v_flex().id("chartroom").track_focus(this.handle).size_full().min_h(0).bg(t.chrome).text_size(13).text_color(t.foreground)
      .on_size_change((size, cx) => this.resized(size, cx))
      .on_key_down((e, cx) => this.onKey(e, cx))
      .on_mouse_down("left", () => this.handle.focus())
      .on_mouse_move((e, cx) => this.resizeMoved(e, cx))
      .on_mouse_up("left", (_e, cx) => this.resizeEnded(cx))
      .on_hover((isHovered, cx) => !isHovered && this.resizeEnded(cx))
      .children(this.headerRows(t, view))
      .when(Boolean(view) && this.isDrawing, (el) => el.child(updateStrip({ t, progress: this.progress, onStop: (cx) => this.stop(cx), onSee: this.isDrawnOver() ? (cx) => this.showOldChart(false, cx) : null })))
      .when(Boolean(view) && this.isAskingAgain && this.canDrawAgain(), (el) => el.child(againStrip({
        t,
        words: fromScratchWords({ name: this.chart.name, sizes: [...this.chart.filesOf.values()].map((paths) => paths.length) }),
        onDraw: (cx) => this.draw(cx, { isFresh: true }),
        onCancel: (cx) => this.dropAgain(cx),
      })))
      .when(Boolean(view) && !this.isAskingAgain && !this.isDrawing && this.isBehind(), (el) => el.child(behindStrip({ t, changed: this.changed, undescribed: undescribedIn(this.chart, this.progress), isOwn: this.kind === "chartroom", onUpdate: canDrawIn(this) ? (cx) => this.draw(cx) : null })))
      .when(Boolean(view) && this.isAskingPage(), (el) => el.child(pageStrip({ t, words: this.pageAsked.words, onSave: (cx) => this.savePage(cx), onCancel: (cx) => this.dropPage(cx) })))
      .when(Boolean(view && this.savingPage), (el) => el.child(savingStrip({ t, saving: this.savingPage })))
      .when(Boolean(error), (el) => el.child(div().flex_none().px(16).py(6).text_size(12).line_height("17px").text_color(t.blocked).child(error)))
      .child(this.isHome ? this.homeBody(t) : this.body(t, view, cx))
      .when(!view, (el) => el.child(keysStrip(this.overChart(t, null))));
  }
}

for (const mixin of [Charting, Asking, Viewport, Levels, Dive, LineBuilding, Impact, Changes, Finding, Picking, Home, Lookout, Editing, Saving, PageSaving, Keys, HeaderView, DetailsView]) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) {
    if (name !== "constructor") Object.defineProperty(Chartroom.prototype, name, Object.getOwnPropertyDescriptor(mixin.prototype, name));
  }
}
