import { exec } from "herdr";
import { isExplanationCurrent, isLevelReady, levelInSlices, levelOf } from "./level-model.js";
import { elkLevel, fromElk, layOut } from "./layout.js";
import { DIVE_FADE } from "./lines.js";
import { FOLDED_SETTING, pauseOn, store } from "./shared.js";
import { NO_STEPS, stepBeside, stepsAfter, stepsTaken } from "./steps-model.js";
import { ARGUMENT_LENGTH, mostBytesOf, partsOf } from "./text-parts.js";

const WIDE = 900;
const MIN_FIT = 0.75;
const ACROSS = 860;
// A Mac takes about a megabyte of arguments for a program, its environment included.
const MAX_LAY = 400 * 1024;
// What stands around the levels in what lay.js is given.
const LAY_ROOM = 1024;
const MAX_AHEAD = 12;
const SECOND_CLICK_MS = 350;

// What showLevel is told when the level is back where it was left.
const IN_PLACE = "in place";

const fitZoom = (elk, width) => Math.min(1, Math.max(MIN_FIT, width / elk.width));

export class Levels {
  forget() {
    Object.assign(this, { folder: null, chartOn: null, kind: "none", chart: null, text: null, stamp: null, progress: null, log: "", isDrawing: false, focus: null, selected: null, steps: NO_STEPS, isSeen: false, isLeaving: false, explanation: null, error: "" });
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
      laid = fromElk(level, { ...elk, direction }, { zoom: this.zoom ?? fitZoom(elk, width), viewWidth: width, insideLabel: level.focus === null ? "Parts" : "Inside" });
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
      const { chart, chartVersion: version } = this;
      cx.spawn(async (cx) => {
        await Promise.resolve();
        try {
          if (version !== this.chartVersion) return;
          const laid = layOut(level, width);
          this.plain.set(key, { width, laid });
          if (this.isOnLevel(chart, key)) this.keepPlainInView(kept?.laid.height ?? laid.height, laid.height);
        } finally {
          this.plainLaying.delete(asked);
          cx.notify();
        }
      });
    }
    return kept?.laid ?? null;
  }

  // Another width gives other columns and another height, so the place is kept as a share of it.
  keepPlainInView(before, after) {
    const heading = this.isWide() ? this.headingNow() : 0;
    this.view(null);
    this.panTo(this.pan.x, (this.pan.y * (heading + after)) / (heading + before));
    this.reveal(this.selected);
  }

  direction() {
    return this.chartWidth() >= ACROSS ? "RIGHT" : "DOWN";
  }

  levelKey(focus, direction) {
    return `${this.chartVersion}:${focus ?? ""}:${direction}`;
  }

  // A project without a chart, or one still being read, has the version of the chart before it.
  isOnLevel(chart, key) {
    return chart === this.chart && key === this.levelKey(this.focus, this.direction());
  }

  lay(levels, cx) {
    const wanted = levels.filter((one) => !this.layouts.has(one.key) && !this.laying.has(one.key));
    if (!wanted.length) return;
    for (const one of wanted) this.laying.add(one.key);
    const { chart, chartVersion: version } = this;
    // One level can fail the others in its call, so each gets another by itself when it is opened.
    const failed = (key, error) => (wanted.length > 1 ? this.layAlone.add(key) : this.layouts.set(key, { error }));
    cx.spawn(async (cx) => {
      try {
        const layouts = await this.laidByElk(wanted.map((one) => elkLevel(one.key, one.level, one.direction)));
        if (version !== this.chartVersion) return;
        for (const { key } of wanted) {
          const laid = layouts[key] ?? { error: "ELK sent no layout for it" };
          if (laid.error) failed(key, laid.error);
          else this.layouts.set(key, laid);
        }
        if (wanted.some((one) => this.isOnLevel(chart, one.key))) {
          this.enter(cx);
          this.reveal(this.selected);
          this.layAhead(cx);
        }
      } catch (error) {
        if (version === this.chartVersion) for (const one of wanted) failed(one.key, error.message ?? String(error));
      } finally {
        for (const one of wanted) this.laying.delete(one.key);
        cx.notify();
      }
    });
  }

  async laidByElk(levels) {
    const payload = JSON.stringify({ levels });
    if (payload.length > MAX_LAY) throw new Error("this level is too big for ELK");
    const result = await exec("bun", [await this.script("lay.js"), ...partsOf(payload, ARGUMENT_LENGTH)]);
    if (result.code !== 0) throw new Error(result.stderr.trim() || `bun ended with ${result.code}`);
    return JSON.parse(result.stdout).layouts;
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
      let wanted = [];
      let length = 0;
      for (const part of queue) {
        await pause();
        if (isOver()) return;
        const key = this.levelKey(part, direction);
        if (this.layAlone.has(key)) continue;
        const one = { key, level: await levelInSlices(chart, part, pause), direction };
        const size = mostBytesOf(JSON.stringify(elkLevel(one.key, one.level, direction)));
        if (size >= MAX_LAY / 4) continue;
        if (length + size > MAX_LAY - LAY_ROOM) {
          if (isOver()) return;
          this.lay(wanted, cx);
          [wanted, length] = [[], 0];
        }
        wanted.push(one);
        length += size;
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

  // A second click has to find the chart where the first one did.
  unfoldSoon(id, cx) {
    const { chart, focus } = this;
    const count = ++this.foldCount;
    cx.timer.after(SECOND_CLICK_MS, (cx) => {
      if (count !== this.foldCount || chart !== this.chart || focus !== this.focus || id !== this.selected) return;
      this.foldDetails(false, cx);
      this.reveal(id);
    });
  }

  foldDetails(isFolded, cx) {
    this.foldCount += 1;
    this.keepInView(() => {
      this.detailsFolded = isFolded;
    });
    store(FOLDED_SETTING, isFolded);
    this.moving(cx);
    cx.notify();
  }

  cardOf(view, id) {
    return [...view.level.inside, ...view.level.outside].find((card) => card.id === id) ?? null;
  }

  pick(card, isOpening, cx, isOnChart = false) {
    if (isOpening && card.isOpenable) return this.open(card, cx);
    if (!isOpening && this.selected === card.id) return this.unpick(cx);
    if (this.selected !== card.id) this.light(cx);
    const isNew = this.selected !== card.id;
    this.selected = card.id;
    if (isNew && this.liveImpact()) this.showImpact(card.id, cx);
    if (isNew) this.explainSoon(cx);
    if (isNew && this.detailsFolded) this.unfoldSoon(card.id, cx);
    if (isNew && !isOnChart) this.reveal(card.id);
    cx.notify();
  }

  // The release that ends a drag is a click too.
  pickOnChart(card, isOpening, cx) {
    this.isCardClick = true;
    if (this.didDrag) {
      this.didDrag = false;
      return;
    }
    const meant = isOpening ? this.clickedFirst() ?? card : card;
    this.clicked = isOpening ? null : { card, level: levelOf(this.chart, this.focus) };
    this.pick(meant, isOpening, cx, true);
  }

  // The details can unfold between the two clicks of a double one, which moves the chart under the pointer.
  clickedFirst() {
    return this.clicked?.level === levelOf(this.chart, this.focus) ? this.clicked.card : null;
  }

  unpick(cx) {
    if (this.selected === null) return;
    this.selected = null;
    this.light(cx);
    cx.notify();
  }

  clickedChart(e, cx) {
    if (this.isCardClick) {
      this.isCardClick = false;
      return;
    }
    if (this.didDrag) return;
    const first = e.click_count >= 2 ? this.clickedFirst() : null;
    this.clicked = null;
    if (first?.isOpenable) return this.pick(first, true, cx, true);
    if (this.liveImpact()) this.hideImpact(cx);
    this.unpick(cx);
  }

  showLevel(focus, picked, cx, after = () => {}, leave = () => this.leaveFor({ focus, selected: picked })) {
    const chart = this.chart;
    const asked = ++this.levelAsked;
    const go = (cx) => {
      if (asked !== this.levelAsked || chart !== this.chart) return;
      leave();
      if (focus !== this.focus) this.hovered = null;
      this.focus = focus;
      this.selected = picked;
      this.enter(cx);
      if (after(cx) !== IN_PLACE) this.reveal(picked);
      cx.notify();
    };
    if (isLevelReady(chart, focus)) return go(cx);
    cx.spawn(async (cx) => {
      await levelInSlices(chart, focus, pauseOn(cx));
      go(cx);
    });
  }

  open(card, cx) {
    if (!card?.isOpenable || this.dive?.isInto) return;
    this.foldCount += 1;
    const fade = () => {
      this.levelFade = DIVE_FADE;
    };
    const leave = () => this.leaveFor({ focus: card.part, selected: null }, card.id);
    this.diveInto(card.id, cx, (cx) => this.showLevel(card.part, null, cx, fade, leave));
  }

  turnBack(cx) {
    this.levelAsked += 1;
    this.endDive();
    this.moving(cx);
    cx.notify();
    return true;
  }

  up(cx) {
    if (this.dive?.isInto) return this.turnBack(cx);
    if (this.focus === null) return false;
    const from = this.focus;
    const parent = this.chart.nodes.get(from)?.parent ?? null;
    this.showLevel(parent === from ? null : parent, `n:${from}`, cx, (cx) => this.outOf(`n:${from}`, cx));
    return true;
  }

  goTo(part, cx) {
    let child = this.focus;
    for (let depth = 0; child !== null && depth < 64 && (this.chart.nodes.get(child)?.parent ?? null) !== part; depth += 1) child = this.chart.nodes.get(child)?.parent ?? null;
    const picked = child === null ? null : `n:${child}`;
    this.showLevel(part, picked, cx, (cx) => this.outOf(picked, cx));
  }

  outOf(picked, cx) {
    const kept = this.explanation;
    const isOld = kept?.status === "asking" || (kept?.status === "done" && !isExplanationCurrent(this.chart, kept));
    if (kept?.card !== picked || isOld) this.explainSoon(cx);
    this.diveOutOf(picked, cx);
  }

  pickedHere() {
    return this.cardOf({ level: levelOf(this.chart, this.focus) }, this.selected)?.id ?? null;
  }

  placeNow(selected = this.pickedHere()) {
    const { zoom, pan } = this.dive?.rest ?? this;
    return { focus: this.focus, selected, zoom, pan, ...this.roomNow() };
  }

  leaveFor(next, opened) {
    this.steps = stepsAfter(this.steps, this.placeNow(opened), next);
  }

  stepTo(by) {
    return this.chart ? stepBeside(this.steps, by, { focus: this.focus, selected: this.pickedHere() }) : null;
  }

  canTravel(by) {
    return this.stepTo(by) !== null;
  }

  travel(by, cx) {
    if (by < 0 && this.dive?.isInto) return this.turnBack(cx);
    const step = this.stepTo(by);
    if (!step) return;
    const arrive = (cx) => {
      const isInPlace = this.settleAt(step);
      this.light(cx);
      this.explainSoon(cx);
      return isInPlace ? IN_PLACE : null;
    };
    this.showLevel(step.focus, step.selected, cx, arrive, () => {
      this.steps = stepsTaken(this.steps, by, step, this.placeNow());
    });
  }

  // What the zoom and the place were made for: another project may be shown at another size.
  roomNow() {
    return this.chart ? { layout: this.levelKey(this.focus, this.direction()), width: this.chartWidth(), view: this.visible() } : null;
  }

  takeUp(view) {
    const { room, ...rest } = view;
    Object.assign(this, rest, { isChecked: true });
    this.backInRoom(view);
  }

  backInRoom({ room, zoom, pan }) {
    if (!room || JSON.stringify(room) === JSON.stringify(this.roomNow()) || this.settleAt({ zoom, pan, ...room })) return;
    Object.assign(this, { zoom: null, pan: { x: 0, y: 0 } });
    this.reveal(this.selected);
  }

  settleAt({ zoom, pan, layout, width, view }) {
    const elk = layout === this.levelKey(this.focus, this.direction()) ? this.layouts.get(layout) : null;
    if (!elk) return false;
    const now = this.visible();
    const isSameWidth = width === this.chartWidth();
    if (isSameWidth && view.width === now.width && view.height === now.height) {
      Object.assign(this, { zoom, pan });
      return true;
    }
    if (elk.error && !isSameWidth) return false;
    const fitAt = (room) => (elk.error ? 1 : fitZoom(elk, room));
    this.view(null);
    this.zoom = zoom === null ? null : this.zoomWithin(zoom);
    this.view(null);
    const scale = (this.zoom ?? fitAt(this.chartWidth())) / (zoom ?? fitAt(width));
    this.panTo(pan.x * scale, pan.y * scale);
    return true;
  }

  step(view, by) {
    const cards = view.laid?.cards ?? [];
    if (!cards.length) return;
    const at = cards.findIndex((card) => card.id === this.selected);
    const next = at < 0 ? (by > 0 ? 0 : cards.length - 1) : Math.min(cards.length - 1, Math.max(0, at + by));
    this.selected = cards[next].id;
    this.reveal(this.selected);
  }
}
