import { exec, home, props, setShared, shared } from "herdr";
import { FIND_HOME, homeFrom, SAME_ROOT, mapFrom } from "./find.js";
import { atOf, CHOOSE, homeOf, homeSources, keyOf, leadsTo, movedAt, rowOf, withOpened } from "./home-model.js";
import { homeRoom, homeScreen } from "./home-view.js";
import { belongsTo } from "./lookout.js";
import { PINNED, isHalfRead, isOpen, isTab, location, store } from "./shared.js";

const KEPT = "chartroom.charts";
const OPENED = "chartroom.opened";
const MOST_SEEN = 8;

export const tellOpened = (space, project = null, place = {}) => setShared(OPENED, { at: Date.now(), space: space.id, folder: space.folder, on: space.machine ?? null, project, ...place });
export const lastTold = () => shared(OPENED)?.at ?? null;

export class Home {
  kept() {
    const kept = shared(KEPT);
    return Array.isArray(kept) ? kept.filter((one) => typeof one?.folder === "string") : [];
  }

  keep() {
    if (this.isHome || !this.folder || !(this.chart || this.isDrawing)) return;
    const { chart } = this;
    const kept = this.kept();
    const next = withOpened(kept, {
      folder: this.folder, on: this.chartOn ?? null, name: chart?.name ?? null, summary: chart?.summary ?? null, files: chart?.files.size ?? null, drawnAt: chart?.meta?.generatedAt ?? null,
    });
    if (next !== kept) setShared(KEPT, next);
  }

  homeSources() {
    return homeSources({ kept: this.kept(), projects: this.projects(), here: location(), homeFolder: home() });
  }

  homeNow() {
    return homeOf({ sources: this.homeSources(), found: this.homeFound, here: location() });
  }

  // Also called while rendering, where a notify would loop.
  goHome(cx) {
    this.endDive();
    this.keepSeen();
    Object.assign(this, { isHome: true, homeAt: null, homeError: "", opening: null, drawFor: null, aim: null, isPicking: false, isSearching: false, isKeysOpen: false, isModelOpen: false, isDrawMenuOpen: false, isSaveMenuOpen: false });
    this.homeScroll.scroll_to_item(0);
    this.checkHome(cx);
    cx.spawn(async () => this.handle.focus());
  }

  watchHome(cx) {
    const told = shared(OPENED);
    if (told && told.at !== this.toldAt) {
      this.toldAt = told.at;
      if (belongsTo(props(), told)) {
        if (!told.project) this.goHome(cx);
        else cx.timer.after(0, (cx) => this.openAsTold(told, cx));
      }
    }
    if (this.isHome && isOpen() && this.homeKey !== JSON.stringify(this.homeSources())) this.checkHome(cx);
  }

  openAsTold({ project, focus = null, selected = null }, cx) {
    this.goal = { kind: "place", folder: project.folder, on: project.on, focus, card: selected };
    this.openProject({ ...project, id: keyOf(project) }, cx);
  }

  checkHome(cx) {
    const sources = this.homeSources();
    this.homeKey = JSON.stringify(sources);
    for (const on of new Set(sources.map((one) => one.on))) {
      if (this.homeChecks.has(on)) this.homeChecks.set(on, true);
      else cx.spawn((cx) => this.checkMachine(on, cx));
    }
  }

  checkDrawings(cx) {
    if (!this.isHome || !isOpen()) return;
    const drawing = this.homeNow().charts.filter((one) => one.isDrawing && !this.homeChecks.has(one.on));
    for (const on of new Set(drawing.map((one) => one.on))) cx.spawn((cx) => this.checkMachine(on, cx));
  }

  async checkMachine(on, cx) {
    this.homeChecks.set(on, false);
    const sources = this.homeSources().filter((one) => one.on === on);
    let answers;
    try {
      const result = await exec("sh", ["-c", FIND_HOME, "find", ...sources.map((one) => one.folder)], { on });
      if (result.code !== 0) throw new Error(result.stderr.trim() || `looking for charts ended with ${result.code}`);
      const found = homeFrom(result.stdout);
      answers = sources.map((one) => [keyOf(one), found.get(one.folder) ?? { root: null, hasChart: false }]);
    } catch (error) {
      answers = sources.map((one) => [keyOf(one), { error: `${on ?? "This computer"} did not answer: ${error.message ?? error}` }]);
    }
    for (const [key, answer] of answers) this.homeFound.set(key, answer);
    const isAskedAgain = this.homeChecks.get(on);
    this.homeChecks.delete(on);
    cx.notify();
    if (isAskedAgain) await this.checkMachine(on, cx);
  }

  homeKeyPressed(k, cx) {
    const now = this.homeNow();
    const at = atOf(now, this.homeAt);
    const { columns } = homeRoom(this.size);
    if (k === "up" || k === "down" || k === "left" || k === "right") {
      this.homeAt = movedAt(now, at, k, columns);
      this.homeScroll.scroll_to_item(rowOf(now, this.homeAt, columns));
    } else if (k === "enter") {
      if (at === CHOOSE) this.chooseFolder(cx);
      else this.openProject([...now.charts, ...now.others].find((one) => one.id === at), cx);
    } else if (k === "escape" && !isTab()) this.hide();
    else return false;
    return true;
  }

  openProject(one, cx, { isDraw = false } = {}) {
    const isThis = (folder, on) => Boolean(folder) && keyOf({ folder, on }) === keyOf(one);
    const isLoaded = this.isChecked && !this.error && !isHalfRead(this) && isThis(this.folder, this.chartOn);
    // A message, or f in the side panel, opens a project over the chart in view, which is then the one seen last.
    this.keepSeen();
    if (!isThis(this.pinned?.folder, this.pinned?.on)) {
      const isElsewhere = this.context === JSON.stringify(location()) && !this.isLeaving && Boolean(this.folder) && !leadsTo(this.folder, one);
      this.pinned = one.isHere && !isElsewhere && !isTab() ? null : { folder: one.folder, on: one.on, label: one.label };
      store(PINNED, this.pinned);
    }
    const place = this.where();
    const context = JSON.stringify(place);
    if (isLoaded) {
      Object.assign(this, { context, place, isLeaving: false });
      this.backToSeen(one, cx);
    } else this.takeView(context, one);
    const view = this.views.get(context);
    const isKnown = isLoaded || isThis(view?.folder, view?.chartOn);
    // The terminal is there already, with another chart still in view.
    if (isKnown && !isLoaded && context === this.context) this.context = null;
    if (isKnown && !isLoaded && context === this.leftFrom) this.leftFrom = null;
    Object.assign(this, { homeAt: one.id, homeError: "", opening: context, openingCard: one.id, drawFor: isDraw ? context : null, aim: this.pinned ? null : { context, one } });
    this.closeMenus();
    this.handle.focus();
    this.refresh(cx);
    if (isKnown) this.leaveHome();
    if (isKnown) this.reachPlaceSoon(cx);
    cx.notify();
  }

  // The terminal can pass through a folder of a project while home is open, which leaves a level nobody looked at.
  keepSeen() {
    if (this.isHome || !this.folder || !this.chart) return;
    const key = keyOf({ folder: this.folder, on: this.chartOn });
    this.seen.delete(key);
    this.seen.set(key, this.viewNow());
    while (this.seen.size > MOST_SEEN) this.seen.delete(this.seen.keys().next().value);
  }

  // What was seen last is kept under the folder of its chart, which can be above the one that was picked.
  lastSeen(one, view) {
    return this.seen.get(keyOf(one)) ?? (view?.folder ? this.seen.get(keyOf({ folder: view.folder, on: view.chartOn })) : undefined);
  }

  takeView(context, one) {
    const isOf = (view) => view?.folder && keyOf({ folder: view.folder, on: view.chartOn }) === keyOf(one);
    const seen = this.lastSeen(one, this.views.get(context)) ?? [this.views.get(context), ...this.views.values()].find(isOf);
    if (seen) this.views.set(context, seen);
  }

  backToSeen(one, cx) {
    const seen = this.seen.get(keyOf(one));
    if (!seen) return;
    const isSameCard = seen.chartVersion === this.chartVersion && seen.focus === this.focus && seen.selected === this.selected;
    const { room, ...view } = seen;
    const { focus, selected, steps, isSeen, zoom, pan, layouts, plain } = view;
    Object.assign(this, seen.chartVersion === this.chartVersion ? { focus, selected, steps, isSeen, zoom, pan, layouts, plain } : view);
    this.backInRoom(seen);
    if (!isSameCard) this.explainSoon(cx);
  }

  async pinAimed(place, { code, stdout }) {
    const { aim } = this;
    if (code !== 0 && code !== 3) return false;
    const { one, context } = aim;
    let isThere = code === 0 ? leadsTo(mapFrom(stdout).folder, one) : keyOf({ folder: place.cwd, on: one.on }) === keyOf(one);
    if (!isThere && code === 3) {
      const same = await exec("sh", ["-c", SAME_ROOT, "same", place.cwd, one.folder], { on: place.on });
      if (this.aim !== aim || this.context !== context) return false;
      if (same.code !== 0 && same.code !== 1) throw new Error(same.stderr.trim() || `looking for its repository ended with ${same.code}`);
      isThere = same.code === 0;
    }
    if (isThere) {
      this.aim = null;
      return false;
    }
    this.pinned = { folder: one.folder, on: one.on, label: one.label };
    store(PINNED, this.pinned);
    const to = this.where();
    const pinned = JSON.stringify(to);
    if (this.folder && keyOf({ folder: this.folder, on: this.chartOn }) === keyOf(one)) Object.assign(this, { context: pinned, place: to, isLeaving: false });
    else this.takeView(pinned, one);
    if (this.opening === context) this.opening = pinned;
    if (this.drawFor === context) this.drawFor = pinned;
    this.readAgain();
    return true;
  }

  leaveHome() {
    Object.assign(this, { isHome: false, opening: null });
    this.keep();
  }

  wasRead(context, cx) {
    if (this.opening === context) this.leaveHome();
    else this.keep();
    if (this.goal) this.reachGoal(cx);
    if (this.drawFor !== context) return;
    this.drawFor = null;
    if (this.kind === "none" && !this.isDrawing) this.draw(cx);
  }

  wasNotRead(context, isBroken, cx) {
    this.leavePlace(cx);
    if (this.chart && !this.isHome) this.isSeen = true;
    if (this.opening !== context) return;
    if (isBroken) {
      const isDraw = this.drawFor === context;
      Object.assign(this, { drawFor: null, aim: null });
      this.leaveHome();
      if (isDraw) this.draw(cx);
      return;
    }
    Object.assign(this, { opening: null, drawFor: null, aim: null, homeError: this.error });
  }

  homeBody(t) {
    const now = this.homeNow();
    return homeScreen({
      t, home: now, at: atOf(now, this.homeAt), size: this.size, error: this.homeError, opening: this.opening ? this.openingCard : null, homeFolder: home(), scroll: this.homeScroll,
      onOpen: (one, cx) => this.openProject(one, cx),
      onDraw: (one, cx) => this.openProject(one, cx, { isDraw: true }),
      onChoose: (cx) => this.chooseFolder(cx),
    });
  }
}
