import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Popup, VirtualListScrollHandle } from "gpui-base";
import { appHome, exec, focused, home, layout, nextCommand, notify, panes, pickFolder, props, run, settings, spaces, theme, watchFolder } from "herdr";
import { cardIdOn, detailsOf, impactChain, impactInSlices, impactOn, impactSection, isExplanationCurrent, isLevelReady, levelInSlices, levelOf, pickerItems, projectsOf, readChartInSlices } from "./model.js";
import { detailsSize, elkLevel, fromElk, headingType, layOut } from "./layout.js";
import { chartView, detailsView, prebuildLines, SEARCH_KEYS, searchBox } from "./chart.js";
import { searchChart, searchIndexInSlices } from "./search.js";
import { isModelName, MODELS } from "./models.js";
import { asksFor, asksFrom, CHANGED, chartedFrom, chartInParts, explainKey, FIND_ASKS, FIND_EXPLAIN, FIND_CHARTS, FIND_MAP, fromScratchWords, mapFrom, START_ASK, START_DRAW, STOP_ASK, STOP_DRAW } from "./find.js";
import { pickerRows, projectList } from "./projects.js";
import { againStrip, changedStrip, DRAW_WAYS, drawMenu, endedWords, firstDrawing, stepWords, updateStrip } from "./drawing.js";

const BLOCK = "chartroom";
const BUTTON = "chartroom-button";
const MOD = "chartroom";
const ICONS = "mods/workspace-chrome";
const READ_MS = 15000;
const PINNED = "pinned";
const PICKED = "picked";
const MAX_PICKED = 8;
const WATCHED = /\/((chart|graph|progress)\.json|pid)$/;
const MAX_VIEWS = 8;
const WIDE = 900;
const ENTER_MS = 30;
const MOVE_MS = 260;
const NOTE_MS = 2500;
const MIN_ZOOM = 0.6;
const MIN_FIT = 0.75;
const ACROSS = 860;
const MAX_ZOOM = 1.6;
const ZOOM_STEP = 1.2;
// The system keeps a process argument under a megabyte.
const MAX_LAY_ARG = 400 * 1024;
const MAX_AHEAD = 12;
const CHANGED_MS = 30000;

const FOLDED_SETTING = "detailsFolded";
const DETAILS_WIDTH_SETTING = "detailsWidth";
const DETAILS_HEIGHT_SETTING = "detailsHeight";
const IMPACT_WAY_SETTING = "impactDirection";
const IMPACT_DIRECT_SETTING = "impactDirectOnly";
const ASK_MODEL = "askModel";
const ASK_POLL_MS = 1500;
const DRAG_STEP = 4;
const KEEP_IN_VIEW = 120;
const WHEEL_REST_MS = 160;
const HEADING_HEIGHT = 130;
const LOW_VIEW = 700;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const panel = () => find(layout(), BLOCK);
const isShown = () => Boolean(panel()) && panel().hidden !== true;
const isTab = () => Boolean(props()?.tab);
const isOpen = () => isTab() || isShown();
const baseName = (folder) => folder.slice(folder.lastIndexOf("/") + 1) || folder;
// Herdr limits how long a script may run and how long a render may wait.
const pauseOn = (cx) => () => new Promise((resolve) => cx.timer.after(0, () => resolve()));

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

function store(key, value) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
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

  refresh(cx) {
    const place = this.where();
    const context = JSON.stringify(place);
    if (context !== this.context) this.moveTo(context, place);
    if (!place.cwd) return;
    if (this.isReading) {
      this.isStale = true;
      return;
    }
    this.isReading = true;
    this.isStale = false;
    cx.spawn(async (cx) => {
      try {
        await this.read(context, place, cx);
      } catch (error) {
        if (context === this.context) this.error = `The chart could not be read: ${error.message ?? error}`;
      } finally {
        this.isReading = false;
        if (context === this.context) this.isChecked = true;
        if ((context !== this.context || this.isStale) && isOpen()) this.refresh(cx);
        cx.notify();
      }
    });
  }

  async read(context, place, cx) {
    const result = await exec("sh", ["-c", FIND_MAP, "find", place.cwd], { on: place.on });
    if (context !== this.context) return;
    if (result.code === 3) return this.forget();
    if (result.code !== 0) throw new Error(result.stderr.trim() || `looking for the chart ended with ${result.code}`);
    const found = mapFrom(result.stdout);
    if (this.folder && found.folder !== this.folder) {
      Object.assign(this, { chart: null, text: null, stamp: null, focus: null, selected: null, impact: null });
      this.impactAsked += 1;
    }
    Object.assign(this, { folder: found.folder, kind: found.kind, progress: found.progress, log: found.log, isDrawing: found.isDrawing, error: "" });
    if (found.kind === "none") Object.assign(this, { chart: null, text: null, stamp: null });
    else if (found.text === null) await this.readInParts(context, place, found, cx);
    else if (found.text !== this.text) await this.show(found.text, found.stamp, context, cx);
    if (context !== this.context) return;
    this.watch(place, cx);
    if (this.folder !== this.asksFolder) this.loadAsks(cx);
  }

  async close() {
    this.question?.release();
    this.searchField?.release();
    this.foundScroll?.release();
    this.projectScroll?.release();
    this.modelList?.release();
    this.drawMenuList?.release();
  }

  loadAsks(cx) {
    const folder = this.folder;
    this.asksFolder = folder;
    if (!folder || this.place?.on) {
      this.asks = [];
      return;
    }
    cx.spawn(async (cx) => {
      try {
        const result = await exec("sh", ["-c", FIND_ASKS, "asks", folder]);
        if (this.folder !== folder) return;
        this.asks = asksFrom(result.stdout);
        const answered = this.asks.find((one) => one.id === this.waitingFor && one.status !== "asking");
        if (answered) {
          this.waitingFor = null;
          if (answered.status === "done") this.shownAnswer = answered.id;
        }
        if (this.asks.some((one) => one.status === "asking")) cx.timer.after(ASK_POLL_MS, (cx) => this.loadAsks(cx));
      } catch (error) {
        console.log(`chartroom: the answers in ${folder} could not be read: ${error.message ?? error}`);
      }
      cx.notify();
    });
  }

  ask(cx) {
    const question = this.question.value().trim();
    const folder = this.folder;
    if (!question || !this.chart || !folder || this.place?.on) return;
    const { selected: card, focus } = this;
    const id = String(Date.now());
    const model = this.askModel;
    this.question.set_value("");
    this.asks = [{ id, question, card, focus, model, status: "asking" }, ...this.asks];
    this.waitingFor = id;
    cx.spawn(async (cx) => {
      try {
        const started = await exec("sh", ["-c", START_ASK, "ask", folder, await this.script("ask.js"), id, JSON.stringify({ question, card, focus, model })]);
        if (started.code !== 0) throw new Error(started.stderr.trim() || `starting it ended with ${started.code}`);
        cx.timer.after(ASK_POLL_MS, (cx) => this.loadAsks(cx));
      } catch (error) {
        this.asks = this.asks.map((one) => (one.id === id ? { ...one, status: "failed", error: error.message ?? String(error) } : one));
      }
      cx.notify();
    });
    cx.notify();
  }

  stopAsk(one, cx) {
    if (!one.pid) return;
    cx.spawn(async (cx) => {
      const stopped = await exec("sh", ["-c", STOP_ASK, "stop", String(one.pid)]);
      if (stopped.code !== 0) console.log(`chartroom: ${stopped.stderr.trim()}`);
      this.loadAsks(cx);
    });
  }

  showAnswer(one, cx) {
    this.shownAnswer = this.shownAnswer === one.id ? null : one.id;
    cx.notify();
  }

  asksHere() {
    return asksFor(this.asks, { focus: this.focus, card: this.selected });
  }

  lighted() {
    const one = this.asksHere().find((ask) => ask.id === this.shownAnswer);
    const explained = this.explanation?.status === "done" && this.explanation.card === this.selected ? this.explanation.cards ?? [] : [];
    const refs = [...(one?.cards ?? []), ...explained];
    if (!refs.length || !this.chart) return new Set();
    return new Set(refs.map((ref) => cardIdOn(this.chart, this.focus, ref)).filter((id) => id && id !== this.selected));
  }

  explainSoon(cx, isAsked = false) {
    this.explanation = null;
    const card = this.selected;
    if (!card || !this.chart || !this.folder || this.place?.on) return;
    this.explain(card, ++this.explainCount, cx, isAsked);
  }

  explain(card, count, cx, isAsked) {
    const folder = this.folder;
    const key = explainKey(card);
    const chart = this.chart;
    const again = (cx) => cx.timer.after(ASK_POLL_MS, (cx) => count === this.explainCount && this.explain(card, count, cx, false));
    cx.spawn(async (cx) => {
      try {
        const found = await exec("sh", ["-c", FIND_EXPLAIN, "explain", folder, key]);
        if (count !== this.explainCount) return;
        const record = asksFrom(found.stdout)[0] ?? null;
        const isKept = record?.card === card && (record.status === "asking" || (record.status === "done" && isExplanationCurrent(chart, record)));
        if (isKept || (!record && this.explaining?.key === key)) {
          this.explanation = record ?? { card, status: "asking" };
          if (this.explanation.status === "asking") again(cx);
          return;
        }
        if (!isAsked) {
          this.explanation = { card, status: "none" };
          return;
        }
        this.explanation = { card, status: "asking" };
        const started = await exec("sh", ["-c", START_ASK, "explain", folder, await this.script("ask.js"), key, JSON.stringify({ explain: true, card, focus: this.focus })]);
        if (started.code !== 0) throw new Error(started.stderr.trim() || `starting it ended with ${started.code}`);
        this.explaining = { key };
        again(cx);
      } catch (error) {
        if (count === this.explainCount) this.explanation = { card, status: "failed", error: error.message ?? String(error) };
      } finally {
        cx.notify();
      }
    });
  }

  labelOf(card, focus) {
    if (card) return this.cardLabel(card) ?? "this card";
    return focus ? this.chart?.nodes.get(focus)?.label ?? "this part" : this.chart?.name ?? "this app";
  }

  cardLabel(ref) {
    if (ref?.startsWith("n:")) return this.chart?.nodes.get(ref.slice(2))?.label ?? null;
    if (ref?.startsWith("f:")) return this.chart?.files.get(ref.slice(2))?.name ?? ref.slice(2);
    return null;
  }

  askView() {
    const canAsk = Boolean(this.folder) && !this.place?.on;
    return {
      field: this.question,
      isTyping: this.isTyping,
      canAsk,
      reason: this.place?.on ? "Asking about a chart needs the project on this computer." : "",
      subject: this.labelOf(this.selected, this.focus),
      asks: this.asksHere().slice(0, 8),
      shownId: this.shownAnswer,
      onAsk: (cx) => this.ask(cx),
      onShow: (one, cx) => this.showAnswer(one, cx),
      onStop: (one, cx) => this.stopAsk(one, cx),
      model: this.askModel,
      isModelOpen: this.isModelOpen,
      modelCursor: this.modelCursor,
      modelList: this.modelList,
      onModelOpen: (isOpen, cx) => this.openModels(isOpen, cx),
      onModel: (id, cx) => this.pickModel(id, cx),
      onModelKey: (e, cx) => this.modelKey(e, cx),
    };
  }

  openModels(isOpen, cx) {
    this.isModelOpen = isOpen;
    if (isOpen) {
      this.modelCursor = Math.max(0, MODELS.findIndex((one) => one.id === this.askModel));
      this.modelList.focus();
    } else this.handle.focus();
    cx.notify();
  }

  pickModel(id, cx) {
    this.askModel = id;
    store(ASK_MODEL, id);
    this.isModelOpen = false;
    this.question.focus();
    cx.notify();
  }

  modelKey(e, cx) {
    const k = e.key;
    if (k === "down" || k === "up") this.modelCursor = (this.modelCursor + (k === "down" ? 1 : MODELS.length - 1)) % MODELS.length;
    else if (k === "enter") this.pickModel(MODELS[this.modelCursor].id, cx);
    else if (k === "escape") this.openModels(false, cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  canDrawAgain() {
    return this.kind === "chartroom" && Boolean(this.chart) && !this.isDrawing && !this.isStarting && !this.place?.on;
  }

  openDrawMenu(isOpen, cx) {
    this.isDrawMenuOpen = isOpen;
    if (isOpen) {
      this.drawMenuCursor = 0;
      this.drawMenuList.focus();
    } else this.handle.focus();
    cx.notify();
  }

  pickDrawWay(id, cx) {
    this.openDrawMenu(false, cx);
    if (id === "update") this.draw(cx);
    else this.askAgain(cx);
  }

  drawMenuKey(e, cx) {
    const k = e.key;
    if (k === "down" || k === "up") this.drawMenuCursor = (this.drawMenuCursor + (k === "down" ? 1 : DRAW_WAYS.length - 1)) % DRAW_WAYS.length;
    else if (k === "enter") this.pickDrawWay(DRAW_WAYS[this.drawMenuCursor].id, cx);
    else if (k === "escape") this.openDrawMenu(false, cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  askAgain(cx) {
    if (!this.canDrawAgain()) return;
    this.isAskingAgain = true;
    cx.notify();
  }

  dropAgain(cx) {
    this.isAskingAgain = false;
    cx.notify();
  }

  // exec hands back at most 8 MiB.
  async readInParts(context, place, found, cx) {
    if (found.stamp === this.stamp) return;
    const run = async ([command, ...args]) => {
      const result = await exec(command, args, { on: place.on });
      if (result.code !== 0) throw new Error(result.stderr.trim() || `reading the chart ended with ${result.code}`);
      return result.stdout;
    };
    const text = await chartInParts(run, found.folder, found.stamp, found.size);
    if (context !== this.context) return;
    if (text === null) this.isStale = true;
    else await this.show(text, found.stamp, context, cx);
  }

  async show(text, stamp, context, cx) {
    const pause = pauseOn(cx);
    const chart = await readChartInSlices(text, pause);
    await levelInSlices(chart, chart.nodes.has(this.focus) ? this.focus : null, pause);
    if (context !== this.context) return;
    this.chart = chart;
    this.text = text;
    this.stamp = stamp;
    if (!this.chart.nodes.has(this.focus)) this.focus = null;
    this.chartVersion = ++this.lastVersion;
    this.impact = null;
    this.impactAsked += 1;
    this.layouts = new Map();
    this.plain = new Map();
    this.changed = null;
    this.enter(cx);
    this.checkChanged(cx);
    if (this.selected) this.explainSoon(cx);
    this.indexSoon(cx);
  }

  checkChanged(cx) {
    const chart = this.chart;
    const folder = this.folder;
    const repos = (chart?.meta?.repos ?? []).filter((repo) => repo.head);
    if (!chart || !folder || this.isDrawing || !repos.length) return;
    const file = `${folder}/.chartroom/chart.json`;
    cx.spawn(async (cx) => {
      try {
        const result = await exec("sh", ["-c", CHANGED, "changed", folder, file, ...repos.flatMap((repo) => [repo.path ?? "", repo.head])], { on: this.place?.on });
        if (result.code !== 0 || this.chart !== chart) return;
        const [commits, files] = result.stdout.trim().split(" ").map(Number);
        this.changed = { commits: commits || 0, files: files || 0 };
      } catch (error) {
        console.log(`chartroom: could not tell what changed in ${folder}: ${error.message ?? error}`);
      }
      cx.notify();
    });
  }

  enter(cx) {
    const count = ++this.levelCount;
    this.zoom = null;
    this.pan = { x: 0, y: 0 };
    this.isEntering = true;
    cx.timer.after(ENTER_MS, (cx) => {
      if (this.levelCount !== count) return;
      this.isEntering = false;
      cx.notify();
    });
  }

  light(cx) {
    const count = ++this.litCount;
    this.isLitEntering = true;
    cx.timer.after(ENTER_MS, (cx) => {
      if (this.litCount !== count) return;
      this.isLitEntering = false;
      cx.notify();
    });
  }

  // The app reports sizes without its zoom applied.
  unzoomed(size) {
    const zoom = Number(settings()?.zoom) || 1;
    return { width: size.width / zoom, height: size.height / zoom };
  }

  resized(reported, cx) {
    const size = this.unzoomed(reported);
    const isChange = this.hasSize && Math.round(size.width) !== Math.round(this.size.width);
    this.size = size;
    this.hasSize = true;
    if (isChange && this.chart) this.moving(cx);
    cx.notify();
  }

  moving(cx) {
    const count = ++this.moveCount;
    this.isMoving = true;
    cx.timer.after(MOVE_MS, (cx) => {
      if (this.moveCount !== count) return;
      this.isMoving = false;
      cx.notify();
    });
  }

  zoomTo(next, cx, around = null) {
    const before = this.zoomNow();
    this.zoom = next === null ? null : Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    if (next === null) this.pan = { x: 0, y: 0 };
    else if (around) {
      const scale = this.zoom / before;
      this.panTo((this.pan.x + around.x) * scale - around.x, (this.pan.y + around.y) * scale - around.y);
    }
    this.moving(cx);
    cx.notify();
  }

  wheelZoom(next, around, cx) {
    const before = this.zoomNow();
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    if (around) {
      const scale = this.zoom / before;
      this.panTo((this.pan.x + around.x) * scale - around.x, (this.pan.y + around.y) * scale - around.y);
    }
    const count = ++this.wheelCount;
    this.isWheeling = true;
    cx.timer.after(WHEEL_REST_MS, (cx) => {
      if (count !== this.wheelCount) return;
      this.isWheeling = false;
      cx.notify();
    });
    cx.notify();
  }

  panTo(x, y) {
    const laid = this.memo?.laid;
    const view = this.visible();
    const width = Math.max(laid?.width ?? 0, KEEP_IN_VIEW);
    const height = Math.max((laid?.height ?? 0) + (this.isWide() ? this.headingNow() : 0), KEEP_IN_VIEW);
    const between = (value, low, high) => Math.min(high, Math.max(low, value));
    this.pan = { x: between(x, KEEP_IN_VIEW - view.width, width - KEEP_IN_VIEW), y: between(y, KEEP_IN_VIEW - view.height, height - KEEP_IN_VIEW) };
  }

  pressed(e) {
    this.drag = { x: e.position.x, y: e.position.y, pan: { ...this.pan } };
    this.didDrag = false;
    this.isCardClick = false;
  }

  dragged(e, cx) {
    if (!this.drag) return;
    const dx = e.position.x - this.drag.x;
    const dy = e.position.y - this.drag.y;
    if (!this.didDrag && Math.hypot(dx, dy) < DRAG_STEP) return;
    this.didDrag = true;
    this.panTo(this.drag.pan.x - dx, this.drag.pan.y - dy);
    cx.notify();
  }

  released(cx) {
    if (!this.drag) return;
    this.drag = null;
    cx.notify();
  }

  visible() {
    return this.viewSize ?? { width: this.chartWidth(), height: this.size.height };
  }

  headingSized(size, cx) {
    const height = this.unzoomed(size).height;
    if (Math.round(height) === Math.round(this.headingHeight ?? -1)) return;
    this.headingHeight = height;
    cx.notify();
  }

  zoomNow() {
    return this.memo?.laid?.zoom ?? 1;
  }

  headingNow() {
    return this.headingHeight ?? HEADING_HEIGHT * this.zoomNow();
  }

  hover(id, isHovered, cx) {
    const next = isHovered ? id : this.hovered === id ? null : this.hovered;
    if (next === this.hovered) return;
    this.hovered = next;
    cx.notify();
  }

  forget() {
    Object.assign(this, { folder: null, kind: "none", chart: null, text: null, stamp: null, progress: null, log: "", isDrawing: false, focus: null, selected: null, error: "" });
  }

  watch(place, cx) {
    const dir = `${this.folder}/.chartroom`;
    if (place.on || this.watched === dir) return;
    this.watched = dir;
    const count = ++this.watchCount;
    cx.spawn(async (cx) => {
      try {
        while (this.watchCount === count) {
          const paths = await watchFolder(dir);
          if (this.watchCount === count && isOpen() && paths.some((path) => path === dir || WATCHED.test(path))) this.refresh(cx);
        }
      } catch (error) {
        if (this.watchCount === count) this.watched = null;
        console.log(`chartroom: stopped watching ${dir}: ${error}`);
      }
    });
  }

  async script(name) {
    if (!this.checkout) {
      const result = await exec("sh", ["-c", 'cd "$1" && pwd -P', "where", `${appHome()}/mods/${MOD}`]);
      const folder = result.stdout.trim();
      if (result.code !== 0 || !folder.endsWith("/mods/chartroom")) throw new Error("the Chartroom draws and lays out charts from its checkout: link the mod with install.sh");
      this.checkout = folder.slice(0, -"/mods/chartroom".length);
    }
    return `${this.checkout}/draw/${name}`;
  }

  draw(cx, { isFresh = false } = {}) {
    const place = this.place;
    if (!place?.cwd || this.isDrawing || this.isStarting) return;
    if (place.on) return notify({ title: "Chartroom", body: "Drawing a chart needs the project on this computer.", level: "warning" });
    const isUpdate = this.kind === "chartroom" && !isFresh;
    const context = this.context;
    Object.assign(this, { isStarting: true, isAskingAgain: false });
    cx.spawn(async (cx) => {
      try {
        const script = await this.script("draw.js");
        let folder = this.kind === "none" && !this.folder ? null : this.folder;
        if (!folder) {
          const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: place.cwd });
          folder = top.code === 0 ? top.stdout.trim() : place.cwd;
        }
        const started = await exec("sh", ["-c", START_DRAW, "draw", folder, script, isUpdate ? "--update" : ""]);
        if (started.code !== 0) throw new Error(started.stderr.trim() || `starting it ended with ${started.code}`);
        if (this.context === context) {
          Object.assign(this, { folder, isDrawing: true, progress: { step: "scan", isUpdate, done: 0, total: 0 } });
          this.watch(place, cx);
        }
      } catch (error) {
        notify({ title: "Chartroom", body: `The chart could not be drawn: ${error.message ?? error}`, level: "error" });
      } finally {
        this.isStarting = false;
      }
      cx.notify();
    });
  }

  stop(cx) {
    if (!this.isDrawing || !this.folder) return;
    const folder = this.folder;
    cx.spawn(async (cx) => {
      const stopped = await exec("sh", ["-c", STOP_DRAW, "stop", folder], { on: this.place?.on });
      if (stopped.code !== 0) notify({ title: "Chartroom", body: `The drawing in ${folder} did not stop: ${stopped.stderr.trim() || "it may have ended already"}`, level: "warning" });
      this.refresh(cx);
    });
  }

  view(cx) {
    const direction = this.direction();
    const width = this.chartWidth();
    const level = levelOf(this.chart, this.focus);
    const key = this.levelKey(this.focus, direction);
    const elk = this.layouts.get(key);
    if (!elk && cx) this.lay([{ key, level, direction }], cx);
    const plain = elk?.error ? this.plainLaid(key, level, width, cx) : null;
    const memo = this.memo;
    if (memo?.level === level && memo.elk === elk && memo.plain === plain && memo.width === width && memo.zoom === this.zoom) return memo;
    let laid = null;
    let note = "";
    if (elk && !elk.error) {
      const fit = Math.min(1, Math.max(MIN_FIT, width / elk.width));
      laid = fromElk(level, { ...elk, direction }, { zoom: this.zoom ?? fit, viewWidth: width, insideLabel: level.focus === null ? "Parts" : "Inside" });
    } else if (elk?.error) {
      laid = plain;
      note = `Laid out plainly: ${elk.error}`;
    }
    this.memo = { chart: this.chart, focus: this.focus, level, elk, plain, width, zoom: this.zoom, laid, note };
    return this.memo;
  }

  plainLaid(key, level, width, cx) {
    const kept = this.plain.get(key);
    const asked = `${key}:${width}`;
    if (kept?.width !== width && cx && !this.plainLaying.has(asked)) {
      this.plainLaying.add(asked);
      const version = this.chartVersion;
      cx.spawn(async (cx) => {
        await Promise.resolve();
        try {
          if (version !== this.chartVersion) return;
          const laid = layOut(level, width);
          prebuildLines(laid);
          this.plain.set(key, { width, laid });
        } finally {
          this.plainLaying.delete(asked);
          cx.notify();
        }
      });
    }
    return kept?.laid ?? null;
  }

  direction() {
    return this.chartWidth() >= ACROSS ? "RIGHT" : "DOWN";
  }

  levelKey(focus, direction) {
    return `${this.chartVersion}:${focus ?? ""}:${direction}`;
  }

  lay(levels, cx) {
    const wanted = levels.filter((one) => !this.layouts.has(one.key) && !this.laying.has(one.key));
    if (!wanted.length) return;
    for (const one of wanted) this.laying.add(one.key);
    const version = this.chartVersion;
    cx.spawn(async (cx) => {
      try {
        const payload = JSON.stringify({ levels: wanted.map((one) => elkLevel(one.key, one.level, one.direction)) });
        if (payload.length > MAX_LAY_ARG) throw new Error("this level is too big for ELK");
        const result = await exec("bun", [await this.script("lay.js"), payload]);
        if (result.code !== 0) throw new Error(result.stderr.trim() || `bun ended with ${result.code}`);
        const { layouts } = JSON.parse(result.stdout);
        if (version !== this.chartVersion) return;
        for (const one of wanted) this.layouts.set(one.key, layouts[one.key] ?? { error: "ELK sent no layout for it" });
        if (wanted.some((one) => one.key === this.levelKey(this.focus, this.direction()))) {
          this.enter(cx);
          this.layAhead(cx);
        }
      } catch (error) {
        if (version === this.chartVersion) for (const one of wanted) this.layouts.set(one.key, { error: error.message ?? String(error) });
      } finally {
        for (const one of wanted) this.laying.delete(one.key);
        cx.notify();
      }
    });
  }

  layAhead(cx) {
    const level = this.memo?.level;
    if (!level) return;
    const direction = this.direction();
    const parts = [...level.inside, ...level.outside].filter((card) => card.isOpenable).map((card) => card.part);
    if (level.focus !== null) parts.push(this.chart.nodes.get(level.focus)?.parent ?? null);
    const queue = [...new Set(parts)].slice(0, MAX_AHEAD);
    const run = ++this.aheadCount;
    const chart = this.chart;
    const isOver = () => run !== this.aheadCount || chart !== this.chart || level.focus !== this.focus;
    cx.spawn(async (cx) => {
      const pause = pauseOn(cx);
      const wanted = [];
      for (const part of queue) {
        await pause();
        if (isOver()) return;
        const one = { key: this.levelKey(part, direction), level: await levelInSlices(chart, part, pause), direction };
        if (JSON.stringify(elkLevel(one.key, one.level, direction)).length < MAX_LAY_ARG / 4) wanted.push(one);
      }
      if (!isOver()) this.lay(wanted, cx);
    });
  }

  isWide() {
    return this.size.width >= WIDE;
  }

  chartWidth() {
    return Math.round(this.isWide() && !this.detailsFolded ? this.size.width - this.detailsShown(true, false) : this.size.width);
  }

  foldDetails(isFolded, cx) {
    this.detailsFolded = isFolded;
    store(FOLDED_SETTING, isFolded);
    this.moving(cx);
    cx.notify();
  }

  cardOf(view, id) {
    return [...view.level.inside, ...view.level.outside].find((card) => card.id === id) ?? null;
  }

  pick(card, isOpening, cx) {
    if (this.didDrag) {
      this.didDrag = false;
      return;
    }
    if (isOpening && card.isOpenable) return this.open(card, cx);
    if (!isOpening && this.selected === card.id) return this.unpick(cx);
    if (this.selected !== card.id) this.light(cx);
    const isNew = this.selected !== card.id;
    this.selected = card.id;
    if (isNew && this.liveImpact()) this.showImpact(card.id, cx);
    if (isNew) this.explainSoon(cx);
    if (isNew && this.detailsFolded) this.foldDetails(false, cx);
    cx.notify();
  }

  pickOnChart(card, isOpening, cx) {
    this.isCardClick = true;
    this.pick(card, isOpening, cx);
  }

  toggleImpact(cx) {
    if (this.liveImpact()) return this.hideImpact(cx);
    if (this.selected) return this.showImpact(this.selected, cx);
    this.noteFor("Pick a card first: i lights what depends on it", cx);
  }

  showImpact(ref, cx) {
    const chart = this.chart;
    const asked = ++this.impactAsked;
    this.impact = { chart, source: ref, result: null };
    cx.notify();
    cx.spawn(async (cx) => {
      const result = await impactInSlices(chart, ref, { direction: this.impactDirection }, pauseOn(cx));
      if (asked !== this.impactAsked || chart !== this.chart) return;
      this.impact = { chart, source: ref, result };
      this.light(cx);
      cx.notify();
    });
  }

  hideImpact(cx) {
    this.impact = null;
    this.impactAsked += 1;
    this.light(cx);
    cx.notify();
  }

  liveImpact() {
    return this.impact?.chart === this.chart ? this.impact : null;
  }

  impactKept(level, what, work) {
    const result = this.liveImpact()?.result;
    if (!result) return null;
    if (!this.impactPlaced.has(result)) this.impactPlaced.set(result, new WeakMap());
    const placed = this.impactPlaced.get(result);
    if (!placed.has(level)) placed.set(level, new Map());
    const key = `${what}:${this.impactDirectOnly}`;
    if (!placed.get(level).has(key)) placed.get(level).set(key, work(result));
    return placed.get(level).get(key);
  }

  impactHere(level) {
    return this.impactKept(level, "on", (result) => {
      const chains = new Map();
      const chainOf = (ref) => {
        if (!chains.has(ref)) chains.set(ref, impactChain(this.chart, result, ref));
        return chains.get(ref);
      };
      return { ...impactOn(this.chart, level, result, { steps: this.impactDirectOnly ? 1 : Infinity }), chainOf };
    });
  }

  impactAsk(card, level) {
    const live = this.liveImpact();
    const isOn = live?.source === card.id;
    const ask = { isOn, counts: isOn ? live.result?.counts ?? null : null, onToggle: (cx) => (isOn ? this.hideImpact(cx) : this.showImpact(card.id, cx)) };
    if (!live?.result) return ask;
    if (isOn) {
      return {
        ...ask,
        section: this.impactKept(level, "section", (result) => impactSection(this.chart, level, result, { directOnly: this.impactDirectOnly })),
        isDirectOnly: this.impactDirectOnly,
        hovered: this.hovered,
        onDirection: (direction, cx) => this.turnImpact(direction, cx),
        onDirectOnly: (isDirectOnly, cx) => this.narrowImpact(isDirectOnly, cx),
        onRow: (row, cx) => this.pickKeepingImpact(row.id, cx),
        onElsewhere: (one, cx) => this.showLevel(this.chart.nodes.get(one.part)?.parent ?? null, `n:${one.part}`, cx, (cx) => this.explainSoon(cx)),
        onHoverRow: (id, isHovered, cx) => this.hover(id, isHovered, cx),
      };
    }
    const reached = this.impactHere(level)?.cards.get(card.id);
    if (!reached) return ask;
    const source = impactChain(this.chart, live.result, live.source).at(-1) ?? live.source;
    return { ...ask, affected: { source, steps: reached.steps, chain: impactChain(this.chart, live.result, reached.ref), isUsedBy: live.result.direction !== "uses", onBack: (cx) => this.backToImpactSource(cx) } };
  }

  turnImpact(direction, cx) {
    if (direction === this.impactDirection) return;
    this.impactDirection = direction;
    store(IMPACT_WAY_SETTING, direction);
    const live = this.liveImpact();
    if (live) this.showImpact(live.source, cx);
  }

  narrowImpact(isDirectOnly, cx) {
    this.impactDirectOnly = isDirectOnly;
    store(IMPACT_DIRECT_SETTING, isDirectOnly);
    this.light(cx);
    cx.notify();
  }

  pickKeepingImpact(id, cx) {
    if (this.selected !== id) this.light(cx);
    this.selected = id;
    this.explainSoon(cx);
    if (this.detailsFolded) this.foldDetails(false, cx);
    cx.notify();
  }

  backToImpactSource(cx) {
    const ref = this.liveImpact()?.source;
    if (!ref) return;
    const view = this.view(cx);
    if (view && [...view.level.inside, ...view.level.outside].some((card) => card.id === ref)) return this.pickKeepingImpact(ref, cx);
    const at = ref.startsWith("f:") ? this.chart.files.get(ref.slice(2))?.n ?? null : this.chart.nodes.get(ref.slice(2))?.parent ?? null;
    this.showLevel(at, ref, cx, (cx) => this.explainSoon(cx));
  }

  noteFor(words, cx) {
    const count = ++this.noteCount;
    this.statusNote = words;
    cx.notify();
    cx.timer.after(NOTE_MS, (cx) => {
      if (this.noteCount !== count) return;
      this.statusNote = "";
      cx.notify();
    });
  }

  unpick(cx) {
    if (this.selected === null) return;
    this.selected = null;
    this.light(cx);
    cx.notify();
  }

  clickedChart(cx) {
    if (this.isCardClick) {
      this.isCardClick = false;
      return;
    }
    if (this.didDrag) return;
    if (this.liveImpact()) this.hideImpact(cx);
    this.unpick(cx);
  }

  showLevel(focus, picked, cx, after = () => {}) {
    const chart = this.chart;
    const asked = ++this.levelAsked;
    const go = (cx) => {
      if (asked !== this.levelAsked || chart !== this.chart) return;
      this.focus = focus;
      this.selected = picked;
      this.enter(cx);
      after(cx);
      cx.notify();
    };
    if (isLevelReady(chart, focus)) return go(cx);
    cx.spawn(async (cx) => {
      await levelInSlices(chart, focus, pauseOn(cx));
      go(cx);
    });
  }

  open(card, cx) {
    if (!card?.isOpenable) return;
    this.showLevel(card.part, null, cx);
  }

  up(cx) {
    if (this.focus === null) return false;
    const from = this.focus;
    const parent = this.chart.nodes.get(from)?.parent ?? null;
    this.showLevel(parent === from ? null : parent, `n:${from}`, cx);
    return true;
  }

  goTo(part, cx) {
    let child = this.focus;
    for (let depth = 0; child !== null && depth < 64 && (this.chart.nodes.get(child)?.parent ?? null) !== part; depth += 1) child = this.chart.nodes.get(child)?.parent ?? null;
    this.showLevel(part, child === null ? null : `n:${child}`, cx);
  }

  step(view, by) {
    const cards = view.laid?.cards ?? [];
    if (!cards.length) return;
    const at = cards.findIndex((card) => card.id === this.selected);
    const next = at < 0 ? (by > 0 ? 0 : cards.length - 1) : Math.min(cards.length - 1, Math.max(0, at + by));
    this.selected = cards[next].id;
  }

  openSearch(cx) {
    this.indexSoon(cx);
    Object.assign(this, { isSearching: true, found: [], foundCursor: 0 });
    this.searchField.set_value("");
    this.searchField.focus();
    cx.notify();
  }

  closeSearch(cx) {
    this.isSearching = false;
    this.handle.focus();
    cx.notify();
  }

  leaveSearch(cx) {
    if (!this.isSearching) return;
    this.isSearching = false;
    cx.notify();
  }

  searchFor(cx) {
    if (!this.chart || !this.isSearching || this.indexedChart !== this.chart) return;
    this.found = searchChart(this.searchIndex, this.searchField.value());
    this.foundCursor = 0;
    if (this.found.length > 0) this.foundScroll.scroll_to_item(0);
    cx.notify();
  }

  indexSoon(cx) {
    const chart = this.chart;
    if (!chart || this.indexedChart === chart || this.indexing === chart) return;
    this.indexing = chart;
    cx.spawn(async (cx) => {
      const index = await searchIndexInSlices(chart, pauseOn(cx));
      if (this.indexing === chart) this.indexing = null;
      if (this.chart !== chart) return;
      Object.assign(this, { searchIndex: index, indexedChart: chart });
      this.searchFor(cx);
    });
  }

  jumpTo(one, cx) {
    if (!one || !this.chart) return;
    this.closeSearch(cx);
    const focus = one.focus !== null && this.chart.nodes.has(one.focus) ? one.focus : null;
    this.showLevel(focus, one.ref, cx, (cx) => {
      this.light(cx);
      this.explainSoon(cx);
      if (this.detailsFolded) this.foldDetails(false, cx);
    });
  }

  projects() {
    return projectsOf(spaces(), this.picked);
  }

  togglePicker(cx) {
    this.isPicking = !this.isPicking;
    this.isSearching = false;
    if (this.isPicking) {
      const rows = pickerRows(this.projects());
      const current = rows.findIndex((row) => (row.kind === "follow" ? !this.pinned : row.kind === "project" && row.project.folder === this.pinned?.folder && row.project.on === (this.pinned.on ?? null)));
      this.cursor = Math.max(0, current);
      this.showPicked();
      this.checkCharts(cx);
    }
    cx.notify();
  }

  showPicked() {
    const item = pickerItems(this.projects()).findIndex((one) => one.row === this.cursor);
    if (item >= 0) this.projectScroll.scroll_to_item(item);
  }

  checkCharts(cx) {
    const byMachine = new Map();
    for (const project of this.projects()) {
      if (!byMachine.has(project.on)) byMachine.set(project.on, []);
      byMachine.get(project.on).push(project);
    }
    for (const [on, projects] of byMachine) {
      cx.spawn(async (cx) => {
        try {
          const result = await exec("sh", ["-c", FIND_CHARTS, "find", ...projects.map((project) => project.folder)], { on });
          if (result.code !== 0) throw new Error(result.stderr.trim() || `looking for charts ended with ${result.code}`);
          const found = chartedFrom(result.stdout);
          for (const project of projects) this.charted.set(project.key, { map: found.get(project.folder) ?? null, error: null });
        } catch (error) {
          for (const project of projects) this.charted.set(project.key, { map: null, error: `${on ?? "This computer"} did not answer: ${error.message ?? error}` });
        }
        cx.notify();
      });
    }
  }

  onRow(row, cx) {
    if (row.kind === "follow") this.pin(null, cx);
    else if (row.kind === "project") this.pin({ folder: row.project.folder, on: row.project.on, label: row.project.label }, cx);
    else this.chooseFolder(cx);
  }

  pin(project, cx) {
    this.pinned = project;
    store(PINNED, project);
    this.isPicking = false;
    this.refresh(cx);
    this.enter(cx);
    cx.notify();
  }

  chooseFolder(cx) {
    cx.spawn(async (cx) => {
      try {
        const folder = await pickFolder({ prompt: "Chart" });
        if (!folder) return;
        this.picked = [folder, ...this.picked.filter((one) => one !== folder)].slice(0, MAX_PICKED);
        store(PICKED, this.picked);
        this.pin({ folder, on: null, label: baseName(folder) }, cx);
      } catch (error) {
        notify({ title: "Chartroom", body: `The folder picker did not open: ${error.message ?? error}`, level: "error" });
      }
    });
  }

  spaceFor(place) {
    const list = spaces();
    return place.space ?? list.find((one) => one.folder === place.cwd && (one.machine ?? null) === place.on)?.id ?? list.find((one) => one.active)?.id ?? null;
  }

  openFullSize() {
    const place = this.place;
    if (!place?.cwd) return;
    const space = spaces().find((one) => one.active);
    const ours = space ? this.fullSizeTab(space) : null;
    if (ours) return run("tab.select", { id: ours });
    const folder = this.folder ?? place.cwd;
    const project = this.pinned ?? { folder, on: place.on, label: this.chart?.name ?? baseName(folder) };
    run("tab.new", { space: this.spaceFor(place), name: "Chartroom", mod: MOD, props: { tab: true, project, focus: this.focus, selected: this.selected } });
  }

  hide() {
    const pane = focused()?.pane;
    run("layout.hide", { id: BLOCK });
    if (pane) run("pane.focus", { pane });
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

  wheel(e, cx) {
    if (!this.memo?.laid || this.isSearching || this.isPicking) return;
    const m = e.modifiers ?? {};
    const dx = e.delta?.x ?? 0;
    const dy = e.delta?.y ?? 0;
    if (!(m.shift || m.platform) && this.memo.laid.lines) {
      if (Math.abs(dy) >= 0.5) this.wheelZoom(this.zoomNow() * Math.pow(1.0025, dy), e.local_position ?? null, cx);
    } else {
      this.panTo(this.pan.x - dx, this.pan.y - dy);
      cx.notify();
    }
    cx.stop_propagation();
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
