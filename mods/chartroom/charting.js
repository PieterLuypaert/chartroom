import { appHome, exec, home, notify, watchFolder } from "herdr";
import { isLevelReady, levelInSlices } from "./level-model.js";
import { readChartInSlices } from "./model.js";
import { BIG_FILES, CHANGED, changedFrom, chartInParts, comparedRepos, COUNT_FILES, FIND_MAP, mapFrom, START_DRAW, STOP_DRAW } from "./find.js";
import { DRAW_WAYS } from "./drawing.js";
import { cursorAfter, NO_ROW } from "./dropdown.js";
import { isUnfinished } from "./drawing-model.js";
import { waitFor } from "./lookout.js";
import { levelsToCheck, NO_STEPS, stepsOn } from "./steps-model.js";
import { MOD, baseName, canDrawIn, isHalfRead, isOpen, pauseOn, placeInView } from "./shared.js";

const WATCHED = /\/((chart|graph|progress)\.json|pid)$/;

// A chart that is there and cannot be read, unlike a machine that does not answer.
class BrokenChart extends Error {}

export class Charting {
  refresh(cx) {
    const place = this.where();
    const context = JSON.stringify(place);
    if (context !== this.context) {
      const shown = () => JSON.stringify([this.folder, this.chartOn]);
      const before = shown();
      const menu = this.openMenu();
      this.moveTo(context, place);
      this.takeKeysFrom(menu, cx);
      this.loadOwnAsks(cx);
      const isExplained = this.explanation?.card === this.selected;
      if (shown() !== before || !isExplained) this.explainSoon(cx);
    }
    if (!place.cwd) return;
    this.followDrawing(cx);
    const machine = place.on ?? null;
    const running = this.reads.get(machine);
    if (running) {
      running.isStale = true;
      return;
    }
    const own = { isStale: false };
    this.reads.set(machine, own);
    this.noteReads();
    cx.spawn(async (cx) => {
      try {
        await this.read(context, place, cx);
        if (context === this.context) {
          this.isChecked = true;
          if (this.aim?.context !== context) this.wasRead(context, cx);
        }
      } catch (error) {
        if (context === this.context) {
          this.error = `The chart could not be read: ${error.message ?? error}`;
          this.isChecked = true;
          this.wasNotRead(context, error instanceof BrokenChart, cx);
        }
      } finally {
        this.reads.delete(machine);
        this.noteReads();
        if (context === this.context) this.isChecked = true;
        const isHere = (this.place?.on ?? null) === machine;
        if (isHere && (context !== this.context || own.isStale) && isOpen()) this.refresh(cx);
        cx.notify();
      }
    });
  }

  noteReads() {
    this.isReading = this.reads.has(this.place?.on ?? null);
  }

  readAgain() {
    const running = this.reads.get(this.place?.on ?? null);
    if (running) running.isStale = true;
  }

  // A chart that is only left in view gives way once the terminal's machine answers.
  whileInView() {
    const { context, folder } = this;
    const isLeft = placeInView(this) !== this.place;
    return () => context === this.context && (!isLeft || (this.isLeaving && folder === this.folder));
  }

  // A drawing on this computer that is in view while the terminal's machine does not answer.
  followDrawing(cx) {
    const place = placeInView(this);
    if (!this.isDrawing || place === this.place || place.on) return;
    if (this.following) {
      this.following.isStale = true;
      return;
    }
    const own = { isStale: false };
    const isInView = this.whileInView();
    this.following = own;
    cx.spawn(async (cx) => {
      try {
        const result = await exec("sh", ["-c", FIND_MAP, "find", place.cwd], { on: null });
        if (result.code !== 0) throw new Error(result.stderr.trim() || `looking for the chart ended with ${result.code}`);
        const found = mapFrom(result.stdout);
        if (isInView() && found.folder === place.cwd) await this.take(found, place, isInView, cx);
      } catch (error) {
        console.log(`chartroom: could not follow the drawing in ${place.cwd}: ${error.message ?? error}`);
      } finally {
        this.following = null;
        if (own.isStale && isOpen()) this.followDrawing(cx);
        cx.notify();
      }
    });
  }

  async read(context, place, cx) {
    const result = await exec("sh", ["-c", FIND_MAP, "find", place.cwd], { on: place.on });
    if (context !== this.context) return;
    if (this.aim?.context === context && (await this.pinAimed(place, result))) return;
    if (context !== this.context) return;
    if (result.code === 3) {
      this.forget();
      return this.loadOwnAsks(cx);
    }
    if (result.code !== 0) throw new Error(result.stderr.trim() || `looking for the chart ended with ${result.code}`);
    const found = mapFrom(result.stdout);
    const isOther = found.folder !== this.folder || place.on !== this.chartOn;
    const seen = isOther && this.pinned ? this.lastSeen({ folder: found.folder, on: place.on }) : null;
    if (this.folder && isOther) {
      Object.assign(this, { chart: null, text: null, stamp: null, focus: null, selected: null, steps: NO_STEPS, isSeen: false, isChecked: false, impact: null, explanation: null, watched: null });
      this.impactAsked += 1;
      this.watchCount += 1;
      this.leaveMenus(cx);
    }
    if (seen) this.takeUp(seen);
    Object.assign(this, { folder: found.folder, chartOn: place.on, isLeaving: false, error: isHalfRead(this) ? this.error : "" });
    if (seen) this.explainSoon(cx);
    this.loadOwnAsks(cx);
    if (found.isDrawing || found.kind !== "none") this.big = null;
    await this.take(found, place, () => context === this.context, cx);
    if (context === this.context) this.error = "";
  }

  async take(found, place, isInView, cx) {
    Object.assign(this, { kind: found.kind, progress: found.progress, log: found.log, isDrawing: found.isDrawing });
    if (found.kind === "none") Object.assign(this, { chart: null, text: null, stamp: null });
    else if (found.text === null) await this.readInParts(place, found, isInView, cx);
    else if (found.text !== this.text) await this.show(found.text, found.stamp, isInView, cx);
    if (isInView()) this.watch(place, cx);
  }

  async close() {
    this.leaveLookout();
    this.question?.release();
    this.searchField?.release();
    this.foundScroll?.release();
    this.projectScroll?.release();
    this.detailsScroll?.release();
    this.homeScroll?.release();
    this.modelList?.release();
    this.drawMenuList?.release();
    this.saveMenuList?.release();
  }

  // exec hands back at most 8 MiB.
  async readInParts(place, found, isInView, cx) {
    if (found.stamp === this.stamp) return;
    const run = async ([command, ...args]) => {
      const result = await exec(command, args, { on: place.on });
      if (result.code !== 0) throw new Error(result.stderr.trim() || `reading the chart ended with ${result.code}`);
      return result.stdout;
    };
    const text = await chartInParts(run, found.folder, found.stamp, found.size);
    if (!isInView()) return;
    if (text === null) this.readAgain();
    else await this.show(text, found.stamp, isInView, cx);
  }

  async show(text, stamp, isInView, cx) {
    const pause = pauseOn(cx);
    const chart = await readChartInSlices(text, pause).catch((error) => {
      throw new BrokenChart(error.message);
    });
    const nextLevel = () => [this.focus, ...levelsToCheck(chart, this.steps)].find((focus) => !isLevelReady(chart, focus));
    for (let focus = nextLevel(); focus !== undefined; focus = nextLevel()) {
      await levelInSlices(chart, focus, pause);
      await pause();
    }
    if (!isInView()) return;
    this.chart = chart;
    this.text = text;
    this.stamp = stamp;
    if (this.focus !== null && !chart.nodes.has(this.focus)) Object.assign(this, { focus: null, selected: null });
    if (this.selected) this.selected = this.pickedHere();
    this.steps = stepsOn(chart, this.steps);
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
    const repos = comparedRepos(chart);
    if (!chart || !folder || this.isDrawing || !repos.length) return;
    const file = `${folder}/.chartroom/chart.json`;
    cx.spawn(async (cx) => {
      try {
        const result = await exec("sh", ["-c", CHANGED, "changed", folder, file, ...repos], { on: placeInView(this)?.on ?? null });
        if (result.code !== 0 || this.chart !== chart) return;
        this.changed = changedFrom(result.stdout, chart);
      } catch (error) {
        console.log(`chartroom: could not tell what changed in ${folder}: ${error.message ?? error}`);
      }
      cx.notify();
    });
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
          if (this.watchCount !== count || !isOpen() || !paths.some((path) => path === dir || WATCHED.test(path))) continue;
          if (placeInView(this) === this.place) this.refresh(cx);
          else this.followDrawing(cx);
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

  async isTooBigToStart(folder, script, context) {
    const counted = await exec("sh", ["-c", COUNT_FILES, "count", folder, script]);
    const files = Number(counted.stdout.trim() || NaN);
    if (counted.code !== 0 || Number.isNaN(files)) {
      console.log(`chartroom: the code files in ${folder} could not be counted: ${counted.stderr.trim() || counted.stdout.trim() || `it ended with ${counted.code}`}`);
      return false;
    }
    if (!(files > BIG_FILES)) return false;
    if (this.context === context) this.big = { folder, files };
    return true;
  }

  isDrawnOver() {
    return this.isDrawing && Boolean(this.chart && (this.progress?.isUpdate || this.progress?.isFresh));
  }

  isChartHidden() {
    return this.isDrawnOver() && !this.isOldChartShown;
  }

  showOldChart(isShown, cx) {
    this.isOldChartShown = isShown;
    cx.notify();
  }

  leaveBig(cx) {
    this.big = null;
    cx.notify();
  }

  draw(cx, { isFresh = false, isAgreed = false } = {}) {
    const place = placeInView(this);
    if (!place?.cwd || this.isDrawing || this.isStarting || (this.big && !isAgreed)) return;
    if (place.on) return notify({ title: "Chartroom", body: "Drawing a chart needs the project on this computer.", level: "warning" });
    const isUpdate = this.kind === "chartroom" && !isFresh;
    const isFirst = this.kind === "none" && !isUnfinished(this.progress);
    const { context } = this;
    const isInView = this.whileInView();
    const label = this.chart?.name;
    Object.assign(this, { isStarting: true, isAskingAgain: false, isOldChartShown: false });
    this.handle.focus();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const script = await this.script("draw.js");
        let folder = this.kind === "none" && !this.folder ? null : this.folder;
        if (!folder) {
          const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: place.cwd });
          const isRepo = top.code === 0 && top.stdout.trim() !== home();
          folder = isRepo ? top.stdout.trim() : place.cwd;
        }
        if (isFirst && !isAgreed && (await this.isTooBigToStart(folder, script, context))) return;
        const since = Date.now();
        const started = await exec("sh", ["-c", START_DRAW, "draw", folder, script, isUpdate ? "--update" : isFresh ? "--fresh" : ""]);
        if (started.code !== 0) throw new Error(started.stderr.trim() || `starting it ended with ${started.code}`);
        waitFor({ kind: "chart", folder, label: label ?? baseName(folder), since });
        if (isInView()) {
          Object.assign(this, { folder, chartOn: null, big: null, isDrawing: true, progress: { step: "scan", isUpdate, isFresh, done: 0, total: 0 } });
          this.watch(place, cx);
        }
      } catch (error) {
        notify({ title: "Chartroom", body: `The chart could not be drawn: ${error.message ?? error}`, level: "error" });
      } finally {
        this.isStarting = false;
        cx.notify();
      }
    });
  }

  stop(cx) {
    if (!this.isDrawing || !this.folder) return;
    const folder = this.folder;
    const on = placeInView(this)?.on ?? null;
    cx.spawn(async (cx) => {
      try {
        const stopped = await exec("sh", ["-c", STOP_DRAW, "stop", folder], { on });
        if (stopped.code !== 0) throw new Error(stopped.stderr.trim() || "it may have ended already");
        // Of another machine it is not read again until the terminal is back there. One here is followed to its end.
        if (on && this.folder === folder && placeInView(this) !== this.place) Object.assign(this, { isDrawing: false, progress: { ...this.progress, step: "stopped" } });
      } catch (error) {
        notify({ title: "Chartroom", body: `The drawing in ${folder} did not stop: ${error.message ?? error}`, level: "warning" });
      }
      this.refresh(cx);
      cx.notify();
    });
  }

  canDrawAgain() {
    return this.kind === "chartroom" && Boolean(this.chart) && !this.isDrawing && !this.isStarting && canDrawIn(this);
  }

  openDrawMenu(isOpen, cx) {
    this.isDrawMenuOpen = isOpen;
    if (isOpen) {
      this.drawMenuCursor = NO_ROW;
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
    if (k === "down" || k === "up") this.drawMenuCursor = cursorAfter(k, this.drawMenuCursor, DRAW_WAYS.length);
    else if (k === "enter") {
      if (this.drawMenuCursor !== NO_ROW) this.pickDrawWay(DRAW_WAYS[this.drawMenuCursor].id, cx);
    } else if (k === "escape") this.openDrawMenu(false, cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  askAgain(cx) {
    if (!this.canDrawAgain()) return;
    this.pageAsked = null;
    this.isAskingAgain = true;
    cx.notify();
  }

  dropAgain(cx) {
    this.isAskingAgain = false;
    cx.notify();
  }
}
