import { exec, layout, notify, panes, playSound, props, run, setShared, settings, shared, spaces, window as herdrWindow } from "herdr";
import { endedFrom, FIND_ENDED } from "./find.js";
import { keyOf } from "./home-model.js";
import { cardIdOn, isLevelReady, levelInSlices, levelWith } from "./level-model.js";
import { hasBegun, isWaiting, messageFor, NOT_BEGUN, outcomeOf, recordOf, waitingKey, withoutWaiting, withTarget, withWaiting } from "./ready.js";
import { BLOCK, BUTTON, MOD, find, isOpen, isShown, isTab, location, panel, pauseOn } from "./shared.js";

const WAITING = "chartroom.waiting";
const TARGETS = "chartroom.targets";
const GOAL = "chartroom.goal";
const UNBEGUN = "chartroom.unbegun";
const LOOK_MS = 3000;
const GOAL_MS = 10 * 1000;
const READY = /^(?:chartroom[.:])?ready-(\d+)$/;

const copies = new Set();

const listIn = (key) => (Array.isArray(shared(key)) ? shared(key) : []);
const waiting = () => listIn(WAITING);
const isSameFolder = (a, b) => Boolean(a && b) && keyOf({ folder: a, on: null }) === keyOf({ folder: b, on: null });
const isOnChartHere = ({ folder, chartOn }, wanted) => !chartOn && isSameFolder(folder, wanted);
const isAway = () => herdrWindow()?.active === false;
const placeOf = (space) => ({ space: space.id, folder: space.folder, on: space.machine ?? null });

export function hasButton() {
  const button = find(layout(), BUTTON);
  return Boolean(button) && button.hidden !== true;
}

export function belongsTo(own, { space, folder, on }) {
  if (spaces().some((one) => one.id === own?.space)) return own.space === space;
  return Boolean(own?.project) && own.project.folder === folder && (own.project.on ?? null) === on;
}

export function waitFor(one) {
  setShared(WAITING, withWaiting(waiting(), { ...one, isTab: isTab(), space: (isTab() && props().space) || location().space }));
}

export function stopWaiting(one) {
  setShared(WAITING, waiting().filter((other) => waitingKey(other) !== waitingKey(one)));
}

function take(one) {
  const all = waiting();
  if (!isWaiting(all, one)) return false;
  setShared(WAITING, withoutWaiting(all, one));
  return true;
}

function keepOutcome(one, outcome) {
  const all = waiting();
  if (one.outcome || !isWaiting(all, one)) return false;
  setShared(WAITING, withWaiting(all, { ...one, outcome }));
  return true;
}

function ring(one, outcome) {
  if (one.kind !== "chart" || settings()?.sounds?.enabled === false) return;
  playSound(outcome.end === "done" ? "done" : "blocked");
}

function say(one, outcome) {
  const targets = withTarget(listIn(TARGETS), { ...one, label: outcome.name ?? one.label });
  setShared(TARGETS, targets);
  // Herdr hands a mod's own command only to copies that are shown.
  const isHeard = hasButton() || isShown();
  const action = isHeard ? { name: `${MOD}.ready-${targets.at(-1).number}` } : { name: "layout.show", args: { id: BLOCK } };
  notify({ ...messageFor(one, outcome), action });
}

async function endedAmong(all) {
  const asked = all.map((one) => ({ folder: one.folder, file: recordOf(one) }));
  const looked = await exec("sh", ["-c", FIND_ENDED, "ended", ...asked.flatMap(({ folder, file }) => [folder, file])]);
  if (looked.code !== 0) throw new Error(looked.stderr.trim() || `it ended with ${looked.code}`);
  return endedFrom(looked.stdout, asked).map((found, at) => {
    const outcome = outcomeOf(all[at], found);
    return [all[at], outcome && { ...outcome, isUnbegun: outcome.end === "failed" && !hasBegun(all[at].since, found.record) }];
  }).filter(([, outcome]) => outcome);
}

export class Lookout {
  keepLookout(cx, isKeeper = () => true) {
    cx.timer.every(LOOK_MS, (cx) => {
      if (this.isLookingOut || !waiting().length || !isKeeper()) return;
      this.isLookingOut = true;
      cx.spawn(() => this.lookOut());
    });
  }

  joinLookout(own, cx) {
    this.own = own;
    copies.add(this);
    this.keepLookout(cx, () => !hasButton());
  }

  leaveLookout() {
    copies.delete(this);
  }

  async lookOut() {
    try {
      const known = waiting().filter((one) => one.outcome);
      const open = waiting().filter((one) => !one.outcome);
      const ended = open.length ? await endedAmong(open) : [];
      for (const [one, outcome] of [...known.map((one) => [one, one.outcome]), ...ended]) this.ended(one, outcome);
    } catch (error) {
      console.log(`chartroom: could not see what is ready: ${error.message ?? error}`);
    } finally {
      this.isLookingOut = false;
    }
  }

  ended(one, outcome) {
    if (outcome.end === "stopped") return take(one);
    if (isAway()) return keepOutcome(one, outcome) && ring(one, outcome);
    if (!take(one)) return;
    if (one.kind === "chart" && outcome.isUnbegun) setShared(UNBEGUN, { folder: one.folder, since: one.since, why: outcome.why });
    if (this.isInView(one)) return;
    if (!one.outcome) ring(one, outcome);
    say(one, outcome);
  }

  // A drawing that never began leaves the progress of the one before it.
  whyNotBegun() {
    const last = shared(UNBEGUN);
    if (!last || this.chartOn || !isSameFolder(last.folder, this.folder) || hasBegun(last.since, this.progress)) return "";
    return `The last drawing ended before it began${last.why === NOT_BEGUN ? "." : `: ${last.why}`}`;
  }

  // A chart left in view with the terminal on another machine follows its drawing, but shows no answers.
  isInView({ folder, kind }) {
    const space = spaces().find((one) => one.active);
    const shown = space?.tabs.find((tab) => tab.active)?.id;
    const isTabShown = Boolean(shown) && panes().some((pane) => pane.mod === MOD && pane.tab === shown);
    const isCopyShown = ({ own }) => (own.tab ? isTabShown && belongsTo(own, placeOf(space)) : isShown());
    return [...copies].some((copy) => !copy.isHome && isOnChartHere(copy, folder) && (kind === "chart" || !copy.place?.on) && isCopyShown(copy));
  }

  heardReady(command) {
    const number = Number(READY.exec(command)?.[1]);
    const target = listIn(TARGETS).find((one) => one.number === number);
    if (target) this.openTarget(target);
  }

  openTarget(target) {
    const goal = { at: Date.now(), target };
    if (!target.isTab && panel()) {
      setShared(GOAL, goal);
      if (!isShown()) run("layout.show", { id: BLOCK });
      return;
    }
    const space = this.spaceOf(target);
    if (!space) return;
    setShared(GOAL, { ...goal, place: placeOf(space) });
    if (!space.active) run("space.select", { id: space.id });
    const tab = this.fullSizeTab(space);
    if (tab) return run("tab.select", { id: tab });
    const project = { folder: target.folder, on: null, label: target.label };
    run("tab.new", { space: space.id, name: "Chartroom", mod: MOD, props: { tab: true, space: space.id, isDirect: true, project } });
  }

  spaceOf(target) {
    const all = spaces();
    const onIt = [...copies].filter(({ own, folder }) => own.tab && isSameFolder(folder, target.folder));
    return all.find((space) => onIt.some(({ own }) => belongsTo(own, placeOf(space))) && this.fullSizeTab(space))
      ?? all.find((space) => space.id === target.space) ?? all.find((space) => space.active);
  }

  // Also called while rendering, where a change would loop.
  watchGoal(cx) {
    const goal = shared(GOAL);
    if (!goal || goal.at === this.goalAt || !isOpen()) return;
    if (goal.place ? !isTab() || !belongsTo(this.own, goal.place) : isTab()) return;
    this.goalAt = goal.at;
    if (Date.now() - goal.at < GOAL_MS) cx.timer.after(0, (cx) => this.openGoal(goal.target, cx));
  }

  openGoal(target, cx) {
    const id = keyOf({ folder: target.folder, on: null });
    const now = this.homeNow();
    const known = [...now.charts, ...now.others].find((one) => one.id === id);
    this.goal = target;
    this.openProject(known ?? { id, folder: target.folder, on: null, label: target.label }, cx);
  }

  goalNow() {
    const { goal, chart } = this;
    if (!goal || goal.kind === "chart" || !chart || !isSameFolder(this.folder, goal.folder) || (goal.on ?? null) !== (this.chartOn ?? null)) return null;
    const isThere = (ref) => (ref?.startsWith("f:") ? chart.files.has(ref.slice(2)) : chart.nodes.has(ref?.slice(2)));
    const [focus, selected] = [chart.nodes.has(goal.focus) ? goal.focus : null, isThere(goal.card) ? goal.card : null];
    return { focus: selected === null || cardIdOn(chart, focus, selected) === selected ? focus : levelWith(chart, selected), selected };
  }

  // Where f was pressed is a level of the chart this tab has too, most of the time.
  isPlaceHere() {
    const at = this.goal?.kind === "place" ? this.goalNow() : null;
    return Boolean(at) && at.focus === (this.goal.focus ?? null) && at.selected === (this.goal.card ?? null);
  }

  reachPlaceSoon(cx) {
    if (!this.isPlaceHere()) return;
    const { goal, chart } = this;
    if (isLevelReady(chart, goal.focus)) return this.reachGoal(cx);
    cx.spawn(async (cx) => {
      await levelInSlices(chart, goal.focus, pauseOn(cx));
      if (goal === this.goal && chart === this.chart && !this.isHome) this.reachGoal(cx);
    });
  }

  // One that waits for a machine to answer would move the tab later, when you are elsewhere in it.
  leavePlace(cx) {
    if (this.isPlaceHere()) this.reachGoal(cx);
    else if (this.goal?.kind === "place") this.goal = null;
  }

  reachGoal(cx) {
    const { goal, isSeen } = this;
    const at = this.goalNow();
    this.goal = null;
    if (!at) return;
    const { focus, selected } = at;
    const leave = () => {
      if (isSeen) this.leaveFor({ focus, selected });
    };
    const arrive = (cx) => {
      this.selected = this.pickedHere();
      this.light(cx);
      this.explainSoon(cx);
      if (goal.ask) {
        this.shownAnswer = goal.ask;
        this.loadAsks(cx);
      }
      if (this.detailsFolded && goal.kind !== "place") this.foldDetails(false, cx);
    };
    if (focus !== this.focus || this.dive || !this.view(null).laid) return this.showLevel(focus, selected, cx, arrive, leave);
    this.levelAsked += 1;
    leave();
    this.selected = selected;
    arrive(cx);
    this.reveal(this.selected);
    cx.notify();
  }
}
