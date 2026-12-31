import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import { CALL_OFF, END_ASK, explainKey, FIND_ASKS, FIND_EXPLAIN, START_ASK, STOP_ASK, WHY_NOT_ASKED } from "../mods/chartroom/find.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, click, element, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { Asking } = await import("../mods/chartroom/asking.js");
const { settled } = await import("../mods/chartroom/ready.js");
const { Changes } = await import("../mods/chartroom/changes.js");
const { ASK_KEYS, askBox, suggestionsFor } = await import("../mods/chartroom/asking-view.js");
const { chartView } = await import("../mods/chartroom/chart.js");
const { DetailsView } = await import("../mods/chartroom/details-view.js");
const { Dive } = await import("../mods/chartroom/dive.js");
const { Levels } = await import("../mods/chartroom/levels.js");
const { LineBuilding } = await import("../mods/chartroom/line-building.js");
const { Viewport } = await import("../mods/chartroom/viewport.js");

const text = readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8");
const theme = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent", "solid", "solid_foreground", "working", "blocked"].map((name) => [name, `#${name}`]));
const START = Date.parse("2026-01-01T10:00:00Z");
const POLL = 1500;
const API = "n:api";
const SITE = "n:site";

class Panel {}
for (const mixin of [Viewport, Levels, Dive, LineBuilding, DetailsView, Changes, Asking]) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

const hadWindow = globalThis.window;
let panel;
let asks;
let explains;
let ran;
let timers;
let clock;
let field;
let stored;
const cx = { notify() {}, spawn: (work) => void work(cx), timer: { after: (ms, work) => timers.push({ at: clock + ms, work }) } };
const settle = () => Bun.sleep(0);
const at = (ms = 0) => new Date(START + ms).toISOString();

async function pass(ms) {
  const end = clock + ms;
  for (;;) {
    const next = timers.filter((one) => one.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    timers = timers.filter((one) => one !== next);
    clock = next.at;
    setSystemTime(new Date(START + clock));
    next.work(cx);
    await settle();
  }
  clock = end;
  setSystemTime(new Date(START + clock));
}

const answersTo = {
  [FIND_ASKS]: () => asks.map((one) => JSON.stringify(one)).join("\n"),
  [FIND_EXPLAIN]: ([, key]) => (explains.has(key) ? JSON.stringify(explains.get(key)) : ""),
  [START_ASK]: () => "started",
  [STOP_ASK]: () => "",
  [WHY_NOT_ASKED]: () => "",
  [CALL_OFF]: () => "",
};
const ranScript = (script) => ran.filter((one) => one.script === script).map((one) => one.args);

function explaining(card, more = {}) {
  explains.set(explainKey(card), { id: explainKey(card), card, status: "asking", pid: 71, startedAt: at(clock), model: "sonnet", ...more });
}
const explained = (card) => explaining(card, { status: "done", answer: "It answers.", cards: [], chart: panel.chart.meta.generatedAt ?? null });

beforeEach(() => {
  resetHerdr();
  stored = new Map();
  Object.assign(globalThis, { localStorage: { getItem: () => null, setItem: (key, value) => stored.set(key, value) }, window: { paint_path: () => element("path") } });
  [asks, explains, ran, timers, clock] = [[], new Map(), [], [], 0];
  setSystemTime(new Date(START));
  herdr.exec = async (_command, [, script, , ...args]) => {
    ran.push({ script, args });
    return { code: 0, stdout: await answersTo[script](args), stderr: "" };
  };
  field = { words: "", rows: [], focused: 0 };
  panel = Object.assign(new Panel(), {
    chart: readChart(text), folder: "/tide", place: { on: null }, asks: [], asksFolder: "/tide", waitingFor: null, shownAnswer: null, replying: null, isTyping: false,
    explanation: null, explainCount: 0, asked: null, arriving: null, questionRows: 0, focus: null, selected: null, askModel: null, isModelOpen: false, modelCursor: 0,
    size: { width: 1100, height: 760 }, hasSize: true, detailsDragged: { width: null, height: null }, pan: { x: 0, y: 0 }, resizing: null, moveCount: 0,
    detailsScroll: { scroll_to_item: (index) => field.scrolled = index },
    script: async (name) => `/draw/${name}`,
    question: {
      value: () => field.words,
      set_value: (words) => field.words = words,
      set_selected_range: (range) => field.range = range,
      set_auto_grow: (least, most) => field.rows.push([least, most]),
      focus: () => field.focused += 1,
    },
  });
});
afterEach(() => setSystemTime());
afterAll(() => {
  resetHerdr();
  if (hadWindow === undefined) delete globalThis.window;
  else globalThis.window = hadWindow;
});

const pick = async (card) => {
  panel.selected = card;
  panel.explainSoon(cx);
  await settle();
};
const box = () => askBox(theme, panel.askView());
const details = (impact = null) => {
  panel.canvas = () => ({ kids: [], calls: [] });
  panel.impactAsk = () => impact;
  panel.heading = panel.canvas;
  panel.overChart = () => [];
  panel.editorPlace = () => null;
  return withId(panel.chartBody(theme, { level: levelOf(panel.chart, panel.focus), laid: null }), "details");
};
const breathing = (root) => allIn(root).filter((one) => called(one, "loop").length).map((one) => called(one, "id")[0][0]);

describe("the wait for an answer", () => {
  test("breathes in the answer's place, with a Stop, and scrolls to it", async () => {
    await pick(API);
    field.words = "What breaks?";
    panel.ask(cx);
    await settle();
    const id = panel.asks[0].id;
    expect(field).toMatchObject({ words: "", scrolled: 2 });
    expect(called(details().kids[2], "id")).toEqual([[`answer-${id}`]]);
    expect(breathing(details())).toEqual([0, 1, 2].map((line) => `answer-${id}-line-${line}`).concat(`answer-${id}-dot`));
    expect(wordsIn(withId(details(), `answer-${id}`))).toEqual(["What breaks?", "Default", "Your Claude is reading the code", "Stop"]);
  });

  test("ends in the answer fading in", async () => {
    await pick(API);
    field.words = "What breaks?";
    panel.ask(cx);
    await settle();
    asks = [{ ...panel.asks[0], pid: 7, startedAt: at(), status: "done", answer: "Both sites.", cards: [SITE, API] }];
    await pass(POLL);
    const shown = () => called(withId(details(), `answer-body-${asks[0].id}`), "opacity")[0][0];
    expect(shown()).toBe(0);
    expect(breathing(details())).toEqual([]);
    await pass(100);
    expect(shown()).toBe(1);
    expect([...panel.lighted()]).toEqual([SITE]);
    expect([...panel.cardsWithNews()]).toEqual([]);
  });

  test("a kept answer is shown at once", async () => {
    panel.asks = [{ id: "3", question: "Why?", card: API, status: "done", answer: "So.", cards: [] }];
    await pick(API);
    expect(called(withId(details(), "answer-body-3"), "opacity")[0][0]).toBe(1);
  });

  test("Stop ends a question whose process is not known here yet", async () => {
    await pick(API);
    field.words = "What breaks?";
    panel.ask(cx);
    await settle();
    asks = [{ ...panel.asks[0], pid: 42, startedAt: at() }];
    click(details(), `answer-${asks[0].id}-stop`, cx);
    await settle();
    expect(ranScript(STOP_ASK)).toEqual([["42"]]);
  });

  const LONG_AGO = 40 * 60 * 1000;
  const asked = async (words = "What breaks?") => {
    field.words = words;
    panel.ask(cx);
    await settle();
    const { id, question, card, focus } = panel.asks[0];
    return { id, question, card, focus };
  };
  const statuses = () => panel.asks.map((one) => one.status);
  const withoutProcess = (end = () => 0) => {
    const { exec } = herdr;
    herdr.exec = async (command, args) => {
      if (args[1] === STOP_ASK) return { code: 1, stdout: "", stderr: "that question is answered already" };
      if (args[1] === END_ASK) return { code: end(args[3], args[4]), stdout: "", stderr: "" };
      return exec(command, args);
    };
  };

  test("goes on when the process is slow to begin, and ends in its answer", async () => {
    const one = await asked();
    for (let poll = 0; poll < 2; poll += 1) {
      await pass(POLL);
      expect(statuses()).toEqual(["asking"]);
    }
    asks = [{ ...one, status: "asking", pid: 42, startedAt: at(clock) }];
    await pass(POLL);
    expect(panel.asks).toMatchObject([{ id: one.id, status: "asking", pid: 42 }]);
    asks = [{ ...one, status: "done", answer: "Nothing.", cards: [], startedAt: at(clock) }];
    await pass(POLL);
    expect([statuses(), panel.shownAnswer]).toEqual([["done"], one.id]);
  });

  test("ends with the reason from its log when the process never began, or says so without one", async () => {
    for (const [log, error] of [["ENOSPC: no space left on device", "ENOSPC: no space left on device"], ["", "It ended before it began."]]) {
      answersTo[WHY_NOT_ASKED] = () => log;
      await asked();
      await pass(18 * 1000);
      expect(statuses()[0]).toBe("asking");
      await pass(4 * 1000);
      expect(panel.asks[0]).toMatchObject({ status: "failed", error });
    }
    expect(timers).toEqual([]);
  });

  test("goes on past half an hour while the process runs, as after the computer slept, and ends in its answer", async () => {
    const one = { id: "1", question: "What breaks?", card: null, focus: null, pid: 42, startedAt: at(-LONG_AGO) };
    answersTo[FIND_ASKS] = () => `running ${JSON.stringify({ ...one, status: "asking" })}\n`;
    panel.loadAsks(cx);
    await settle();
    expect(statuses()).toEqual(["asking"]);
    answersTo[FIND_ASKS] = () => JSON.stringify({ ...one, status: "done", answer: "Nothing.", cards: [] });
    await pass(POLL);
    expect(statuses()).toEqual(["done"]);
    answersTo[FIND_ASKS] = () => JSON.stringify({ ...one, status: "asking" });
    panel.loadAsks(cx);
    await settle();
    expect(statuses()).toEqual(["failed"]);
    answersTo[FIND_ASKS] = () => asks.map((other) => JSON.stringify(other)).join("\n");
  });

  test("ends with Stop when the process is gone, for a question and for an explanation", async () => {
    const one = await asked();
    asks = [{ ...one, status: "asking", pid: 42, startedAt: at() }];
    await pass(POLL);
    withoutProcess((folder, record) => {
      if (record === `asks/${one.id}`) asks[0].status = "stopped";
      return folder === "/tide" ? 0 : 1;
    });
    click(details(), `answer-${one.id}-stop`, cx);
    await settle();
    expect(statuses()).toEqual(["stopped"]);

    await pick(API);
    panel.explainSoon(cx, true);
    await settle();
    explaining(API);
    await pass(POLL);
    expect(panel.explanation.status).toBe("asking");
    panel.stopExplaining(cx);
    await settle();
    expect([panel.explanation, panel.madeSince("/tide", API)]).toEqual([{ card: API, status: "none" }, null]);
  });

  test("ends with Stop before there is a record, and only then", async () => {
    await asked();
    withoutProcess(() => 1);
    click(details(), `answer-${panel.asks[0].id}-stop`, cx);
    await settle();
    expect(statuses()).toEqual(["stopped"]);
  });

  test("is read by one round of looks at a time, however often it is loaded", async () => {
    asks = [{ id: "1", question: "Why?", card: null, focus: null, status: "asking", pid: 42, startedAt: at() }];
    for (let load = 0; load < 4; load += 1) panel.loadAsks(cx);
    await settle();
    ran = [];
    await pass(4 * POLL);
    expect(ranScript(FIND_ASKS)).toHaveLength(4);
  });

  test("a question whose process died long ago counts as failed", () => {
    const record = { status: "asking", startedAt: at() };
    expect(settled(record, START + 30 * 60 * 1000)).toBe(record);
    expect(settled(record, START + 32 * 60 * 1000)).toMatchObject({ status: "failed" });
    expect(settled({ status: "asking" }, START)).toEqual({ status: "asking" });
    expect(settled({ status: "done", startedAt: at() }, START * 2)).toMatchObject({ status: "done" });
    expect(settled(null)).toBeNull();
  });
});

describe("Stop before the process has begun", () => {
  const waited = () => herdr.shared("chartroom.waiting") ?? [];
  let said;
  beforeEach(() => {
    const kept = new Map();
    said = [];
    Object.assign(herdr, { shared: (key) => kept.get(key), setShared: (key, value) => void kept.set(key, value), notify: (message) => void said.push(message) });
    const { exec } = herdr;
    herdr.exec = async (command, args) => (args[1] === END_ASK ? { code: 1, stdout: "", stderr: "" } : exec(command, args));
  });
  const holdStart = () => {
    let begin;
    answersTo[START_ASK] = () => new Promise((resolve) => (begin = () => resolve("started")));
    return async () => {
      answersTo[START_ASK] = () => "started";
      begin();
      await settle();
    };
  };
  const ask = async () => {
    field.words = "What breaks?";
    panel.ask(cx);
    await settle();
    return panel.asks[0].id;
  };
  const stopAsk = async (id) => {
    click(details(), `answer-${id}-stop`, cx);
    await settle();
  };
  const statuses = () => panel.asks.map((one) => one.status);

  test("calls the question off, waits for nothing more, and gives no message", async () => {
    const id = await ask();
    expect(waited()).toHaveLength(1);
    await stopAsk(id);
    expect([ranScript(CALL_OFF), statuses(), waited()]).toEqual([[["/tide", id]], ["stopped"], []]);
    await pass(25 * 1000);
    expect([statuses(), said, timers]).toEqual([["stopped"], [], []]);
  });

  test("does so too while the question is still being started", async () => {
    const begin = holdStart();
    const id = await ask();
    await stopAsk(id);
    await begin();
    await pass(25 * 1000);
    expect([ranScript(CALL_OFF), statuses(), waited(), said, timers]).toEqual([[["/tide", id]], ["stopped"], [], [], []]);
  });

  test("starts no question that is called off by then", async () => {
    let found;
    panel.script = () => new Promise((resolve) => (found = resolve));
    const id = await ask();
    await stopAsk(id);
    found("/draw/ask.js");
    await settle();
    expect([ranScript(START_ASK), statuses(), waited()]).toEqual([[], ["stopped"], []]);
  });

  test("ends the process that began just before", async () => {
    const id = await ask();
    answersTo[CALL_OFF] = () => {
      asks = [{ id, question: "What breaks?", card: null, focus: null, status: "asking", pid: 42, startedAt: at() }];
      return "";
    };
    await stopAsk(id);
    answersTo[CALL_OFF] = () => "";
    expect(ranScript(STOP_ASK)).toEqual([["42"]]);
  });

  test("puts Explain back at once, and leaves an explanation asked for after that alone", async () => {
    await pick(API);
    const explain = async () => {
      panel.explainSoon(cx, true);
      await settle();
    };
    await explain();
    const [, , , payload] = ranScript(START_ASK)[0];
    expect(waited()).toHaveLength(1);
    panel.stopExplaining(cx);
    expect(panel.explanation).toEqual({ card: API, status: "none" });
    await settle();
    expect(ranScript(CALL_OFF)).toEqual([["/tide", `${explainKey(API)}-${JSON.parse(payload).since}`]]);
    expect([waited(), [...panel.cardsRead()]]).toEqual([[], []]);
    await pass(25 * 1000);
    expect([panel.explanation, said, timers]).toEqual([{ card: API, status: "none" }, [], []]);
    await explain();
    expect([panel.explanation.status, waited().length]).toEqual(["asking", 1]);
    expect(JSON.parse(ranScript(START_ASK)[1][3]).since).toBeGreaterThan(JSON.parse(payload).since);
  });

  test("puts Explain back while the explanation is still being started", async () => {
    await pick(API);
    const begin = holdStart();
    panel.explainSoon(cx, true);
    await settle();
    panel.stopExplaining(cx);
    await begin();
    await pass(25 * 1000);
    expect([panel.explanation, waited(), said, timers]).toEqual([{ card: API, status: "none" }, [], [], []]);
  });

  test("shows an explanation that was done just before", async () => {
    await pick(API);
    panel.explainSoon(cx, true);
    await settle();
    explained(API);
    const { exec } = herdr;
    herdr.exec = async (command, args) => ([STOP_ASK, END_ASK].includes(args[1]) ? { code: 1, stdout: "", stderr: "that question is answered already" } : exec(command, args));
    panel.stopExplaining(cx);
    await settle();
    await settle();
    expect(panel.explanation).toMatchObject({ status: "done", answer: "It answers." });
  });
});

describe("the text of an answer", () => {
  const written = "**What it does:** Serves the tides.\n\n**Watch out:**\n- It sleeps";
  const shown = (id) => allIn(withId(details(), id)).filter((one) => one.kind === "TextView").map((one) => one.made[1]);

  test("has its titles as headings, and is kept as it was written", async () => {
    panel.asks = [{ id: "3", question: "Why?", card: API, status: "done", answer: written, cards: [] }];
    explaining(API, { status: "done", answer: written, cards: [], chart: panel.chart.meta.generatedAt ?? null });
    await pick(API);
    const read = ["#### What it does\n\nServes the tides.\n\n#### Watch out\n- It sleeps"];
    expect(shown("answer-body-3")).toEqual(read);
    expect(shown(`explained-body-${API}`)).toEqual(read);
    expect(panel.asks[0].answer).toBe(written);
  });

  test("is one text, so all of it can be selected and copied at once", async () => {
    panel.asks = [{ id: "3", question: "Why?", card: API, status: "done", answer: written, cards: [] }, { id: "4", question: "How?", card: API, status: "done", cards: [] }];
    await pick(API);
    expect(shown("answer-body-3").length).toBe(1);
    expect(shown("answer-body-4")).toEqual([""]);
  });
});

describe("a reply", () => {
  const done = (id, more = {}) => ({ id, question: `Question ${id}`, card: API, focus: null, status: "done", answer: "So.", cards: [], model: null, ...more });
  const replyTo = (id) => click(details(), `answer-${id}-reply`, cx);
  const sent = () => JSON.parse(ranScript(START_ASK).at(-1)[3]);
  const send = async (words) => {
    field.words = words;
    panel.ask(cx);
    await settle();
  };
  const offered = () => allIn(details()).flatMap((one) => called(one, "id").map(([id]) => id)).filter((id) => /^answer-\d+-reply$/.test(id));
  const sides = (id) => ["border_t", "border_b", "rounded_t", "rounded_b"].filter((name) => called(withId(details(), `answer-${id}`), name).length);

  test("is offered under the last answer of each conversation only, and not while one is on its way", async () => {
    await pick(API);
    panel.asks = [done("9"), done("7", { follows: "5" }), done("5"), { ...done("3"), status: "failed" }];
    expect(offered()).toEqual(["answer-9-reply", "answer-7-reply"]);
    panel.asks = [{ ...done("8", { follows: "7" }), status: "asking" }, ...panel.asks.slice(1)];
    expect(offered()).toEqual([]);
    panel.asks = [{ ...done("8", { follows: "7" }), status: "stopped" }, ...panel.asks.slice(1)];
    expect(offered()).toEqual(["answer-7-reply"]);
  });

  test("puts the box on the answer, says so, and is sent with what it follows", async () => {
    await pick(API);
    panel.asks = [done("5")];
    replyTo("5");
    expect(field.focused).toBe(1);
    expect(wordsIn(withId(box(), "ask-reply"))).toEqual(["Reply to", "Question 5"]);
    expect(withId(box(), "ask-subject")).toBeUndefined();
    expect(wordsIn(withId(details(), "answer-5-reply"))).toEqual(["Replying"]);
    await send("And why?");
    expect(sent()).toEqual({ question: "And why?", card: API, focus: null, model: null, follows: "5" });
    expect(panel.asks[0]).toMatchObject({ question: "And why?", follows: "5", status: "asking" });
    expect(wordsIn(withId(box(), "ask-subject"))).toEqual(["About", "Server"]);
    await send("Something else");
    expect(sent()).toEqual({ question: "Something else", card: API, focus: null, model: null });
  });

  test("stands under the answer it follows as one card, and is scrolled to", async () => {
    await pick(API);
    panel.asks = [done("9"), done("7", { follows: "5" }), done("5")];
    replyTo("7");
    await send("And why?");
    const [{ id }] = panel.asks;
    const shown = details().kids.map((one) => called(one, "id")[0]?.[0]).filter(Boolean);
    expect(shown).toEqual(["answer-5", "answer-7", `answer-${id}`, "answer-9"]);
    expect(called(details().kids[field.scrolled], "id")).toEqual([[`answer-${id}`]]);
    expect(wordsIn(details())).toContain("Asked  2");
    expect([sides("5"), sides("7"), sides(id), sides("9")]).toEqual([["border_t", "rounded_t"], [], ["border_b", "rounded_b"], ["border_t", "border_b", "rounded_t", "rounded_b"]]);
  });

  test("ends with the ×, with Replying, and with another card, level or project", async () => {
    const isOn = () => Boolean(withId(box(), "ask-reply"));
    await pick(API);
    panel.asks = [done("5")];
    for (const leave of [() => click(box(), "ask-reply-off", cx), () => replyTo("5"), () => pick(SITE), () => { panel.focus = "api"; }, () => { panel.folder = "/other"; }, () => { panel.asks = []; }]) {
      Object.assign(panel, { focus: null, folder: "/tide", asks: [done("5")] });
      await pick(API);
      expect(isOn()).toBe(false);
      replyTo("5");
      expect(isOn()).toBe(true);
      await leave();
      expect(isOn()).toBe(false);
      Object.assign(panel, { focus: null, folder: "/tide", asks: [done("5")] });
      await pick(API);
      expect(isOn()).toBe(false);
    }
    await send("Why?");
    expect(sent()).not.toHaveProperty("follows");
  });

  test("runs on the model of its answer or the one picked for it, and leaves the usual choice alone", async () => {
    await pick(API);
    panel.askModel = "claude-sonnet-5-5";
    panel.asks = [done("5", { model: "claude-opus-5" })];
    replyTo("5");
    expect(panel.askView().model).toBe("claude-opus-5");
    panel.modelList = { focus() {} };
    panel.openModels(true, cx);
    expect(panel.modelCursor).toBe(2);
    panel.pickModel("claude-opus-5-5", cx);
    await send("And why?");
    expect(sent()).toMatchObject({ model: "claude-opus-5-5", follows: "5" });
    expect([panel.askModel, panel.askView().model, stored.size]).toEqual(["claude-sonnet-5-5", "claude-sonnet-5-5", 0]);
    panel.pickModel("claude-opus-5", cx);
    expect([panel.askModel, stored.size]).toEqual(["claude-opus-5", 1]);
  });

  test("runs on the usual choice when the answer's model is unknown or no longer listed", async () => {
    await pick(API);
    panel.askModel = "claude-sonnet-5";
    const { model: _model, ...old } = done("5");
    for (const one of [old, done("5", { model: "opus" })]) {
      Object.assign(panel, { asks: [one], replying: null });
      replyTo("5");
      expect(panel.askView().model).toBe("claude-sonnet-5");
    }
  });

  test("works on a level too, and is one short word in a low side panel", async () => {
    panel.asks = [done("5", { card: null })];
    replyTo("5");
    panel.resized({ width: 460, height: 600 }, cx);
    expect(wordsIn(withId(box(), "ask-reply"))).toEqual(["Reply"]);
    await send("And why?");
    expect(sent()).toEqual({ question: "And why?", card: null, focus: null, model: null, follows: "5" });
  });

  test("pressing Reply does not light the answer's cards", async () => {
    await pick(API);
    panel.asks = [done("5", { cards: [SITE] })];
    let isStopped = false;
    called(withId(details(), "answer-5-reply"), "on_mouse_down")[0][1]({}, { stop_propagation: () => { isStopped = true; } });
    expect(isStopped).toBe(true);
    replyTo("5");
    expect(panel.shownAnswer).toBeNull();
  });

  test("joins the answer above without a gap, with a line between them", async () => {
    await pick(API);
    panel.asks = [done("7", { follows: "5" }), done("5")];
    const [first, second] = ["5", "7"].map((id) => withId(details(), `answer-${id}`));
    expect(called(details(), "gap")).toEqual([]);
    expect([called(first, "mt"), called(first, "mb"), called(second, "mt"), called(second, "mb")]).toEqual([[[5]], [], [], [[3]]]);
    expect([first, second].map((one) => called(one.kids[0], "border_t").length)).toEqual([0, 1]);
    expect(called(details().kids[1], "mt")).toEqual([[2]]);
  });

  test("counts as part of its conversation, of which the newest eight are listed", async () => {
    await pick(API);
    panel.asks = [done("30", { follows: "20" }), ...Array.from({ length: 10 }, (_, i) => done(String(20 - i)))];
    expect(wordsIn(details())).toContain("Asked  8");
    expect(offered()).toEqual(["30", "19", "18", "17", "16", "15", "14", "13"].map((id) => `answer-${id}-reply`));
  });

  test("tints the frame it goes on from, and that of a conversation still waiting", async () => {
    await pick(API);
    const frame = (id) => called(withId(details(), `answer-${id}`), "border_color")[0][0];
    panel.asks = [done("7"), done("5")];
    replyTo("5");
    expect([frame("5"), frame("7")]).toEqual(["#accent", "#border"]);
    panel.asks = [{ ...done("8", { follows: "7" }), status: "asking" }, ...panel.asks];
    replyTo("5");
    expect([frame("8"), frame("7"), frame("5")]).toEqual(["#accent", "#accent", "#border"]);
  });

  test("names a question of several lines on one", async () => {
    await pick(API);
    panel.asks = [done("5", { question: "One\n\ntwo" })];
    replyTo("5");
    expect(wordsIn(withId(box(), "ask-reply"))).toEqual(["Reply to", "One two"]);
  });

  test("lights the frame of its whole conversation when one answer in it is lit", async () => {
    await pick(API);
    panel.asks = [done("7", { follows: "5", cards: [SITE] }), done("5", { cards: [SITE] }), done("3")];
    click(details(), "answer-7", cx);
    const frames = ["5", "7", "3"].map((id) => called(withId(details(), `answer-${id}`), "border_color")[0][0]);
    expect(frames).toEqual(["#accent", "#accent", "#border"]);
    expect(wordsIn(withId(details(), "answer-7"))).toContain("Lit on the chart: 1");
    expect(wordsIn(withId(details(), "answer-5"))).toContain("1 on the chart: click to light them");
  });
});

describe("the cards an answer names", () => {
  const answered = (more) => ({ id: "5", question: "How does it work?", card: null, focus: null, status: "done", answer: "So.", model: null, ...more });
  const says = () => wordsIn(withId(details(), "answer-5")).filter((words) => words.includes("on the chart"));
  const isOffered = () => called(withId(details(), "answer-5"), "on_click").length > 0;
  const outsideIds = (focus) => levelOf(panel.chart, focus).outside.map((card) => card.id);

  test("are not offered when it is about the part you are in, or about parts that are gone", () => {
    for (const [focus, cards] of [["api", ["n:api"]], [null, ["n:before-drawn-again"]]]) {
      panel.focus = focus;
      panel.asks = [answered({ focus, cards })];
      expect([says(), isOffered()]).toEqual([[], false]);
    }
  });

  test("count once each, as many as light up", () => {
    panel.focus = "api";
    panel.asks = [answered({ focus: "api", cards: ["n:api", "n:api.routes", "f:api/src/routes/tides.ts", "f:api/src/routes/ports.ts"] })];
    expect([says(), isOffered()]).toEqual([["1 on the chart: click to light them"], true]);
    click(details(), "answer-5", cx);
    expect([says(), [...panel.lighted()]]).toEqual([["Lit on the chart: 1"], ["n:api.routes"]]);
  });

  test("count only those with a card on the level you are on", () => {
    const { inside, outside } = levelOf(panel.chart, "api.store");
    const beside = outside[0].id;
    expect([...inside, ...outside].map((card) => card.id)).not.toContain("n:api");
    panel.focus = "api.store";
    for (const [cards, count] of [[["n:api"], 0], [["n:api", beside], 1]]) {
      panel.asks = [answered({ focus: "api.store", cards })];
      expect([says(), isOffered()]).toEqual([count ? ["1 on the chart: click to light them"] : [], count > 0]);
    }
    click(details(), "answer-5", cx);
    expect([says(), [...panel.lighted()]]).toEqual([["Lit on the chart: 1"], [beside]]);
    panel.focus = "api";
    expect(outsideIds("api")).not.toContain("n:mail");
    panel.asks = [answered({ focus: "api", cards: ["n:api.store", "n:mail", "n:jobs"] })];
    expect(says()).toEqual(["Lit on the chart: 2"]);
  });

  test("do not count the one you asked about, which is picked already", async () => {
    await pick(API);
    panel.asks = [answered({ card: API, cards: [API, SITE] })];
    expect(says()).toEqual(["1 on the chart: click to light them"]);
    panel.asks = [answered({ card: API, cards: [API] })];
    expect([says(), isOffered()]).toEqual([[], false]);
  });

  test("count in the same way for an explanation", async () => {
    const lit = () => wordsIn(details()).filter((words) => words.endsWith("lit on the chart"));
    const about = (cards) => explaining(API, { status: "done", answer: "So.", cards, chart: panel.chart.meta.generatedAt ?? null });
    about([API, SITE, "f:site/src/pages/home.tsx"]);
    await pick(API);
    expect([lit(), [...panel.lighted()]]).toEqual([["1 lit on the chart"], [SITE]]);
    about([API]);
    await pick(API);
    expect([lit(), [...panel.lighted()]]).toEqual([[], []]);
    panel.focus = "api";
    explaining("n:api.store", { status: "done", answer: "So.", cards: ["n:api.store", "n:mail"], chart: panel.chart.meta.generatedAt ?? null });
    await pick("n:api.store");
    expect(lit()).toEqual([]);
  });
});

describe("the card asked about", () => {
  test("is read until the answer is there, also with another card picked, and then has news", async () => {
    await pick(API);
    field.words = "What breaks?";
    panel.ask(cx);
    await pick(SITE);
    expect([...panel.cardsRead()]).toEqual([API]);
    asks = [{ ...panel.asks[0], pid: 7, startedAt: at(), status: "done", answer: "Both.", cards: [] }];
    await pass(POLL);
    expect([...panel.cardsRead()]).toEqual([]);
    expect([...panel.cardsWithNews()]).toEqual([API]);
    await pick(API);
    expect([...panel.cardsWithNews()]).toEqual([]);
  });

  test("a stopped or failed question leaves no news", async () => {
    panel.asks = [{ id: "1", card: API, status: "asking" }, { id: "2", card: SITE, status: "asking" }];
    asks = [{ id: "1", card: API, status: "stopped" }, { id: "2", card: SITE, status: "failed" }];
    panel.loadAsks(cx);
    await settle();
    expect([...panel.cardsWithNews()]).toEqual([]);
  });

  test("answers that were there already are no news", async () => {
    asks = [{ id: "1", card: API, status: "done", answer: "So.", cards: [] }];
    panel.loadAsks(cx);
    await settle();
    expect([...panel.cardsWithNews()]).toEqual([]);
  });

  test("a file inside a part lights that part on the level above", () => {
    panel.asks = [{ id: "1", card: "f:api/src/routes/tides.ts", status: "asking" }];
    expect([...panel.cardsRead()]).toEqual([API]);
    panel.focus = "api";
    expect([...panel.cardsRead()]).toEqual(["n:api.routes"]);
    panel.focus = "api.routes";
    expect([...panel.cardsRead()]).toEqual(["f:api/src/routes/tides.ts"]);
  });

  test("a question about a level lights no card, and nothing is lit for a project elsewhere", () => {
    panel.asks = [{ id: "1", card: null, focus: null, status: "asking" }];
    expect([...panel.cardsRead()]).toEqual([]);
    panel.asks = [{ id: "1", card: API, status: "asking" }];
    panel.askedHere().news.add(API);
    panel.place = { on: "far" };
    expect([...panel.cardsRead(), ...panel.cardsWithNews()]).toEqual([]);
  });

  test("another project starts with no news and nothing being read", () => {
    panel.askedHere().news.add(API);
    panel.askedHere().reading.set(SITE, null);
    panel.folder = "/other";
    expect([...panel.cardsRead(), ...panel.cardsWithNews()]).toEqual([]);
  });

  test("reaches the chart", () => {
    Object.assign(panel, { linesShown: new Map(), linesWanted: new Map(), impactHere: () => null, asks: [{ id: "1", card: API, status: "asking" }] });
    panel.askedHere().news.add(SITE);
    const cards = levelOf(panel.chart, null).inside.map((card) => ({ ...card, isInside: true, x: 0, y: 0, w: 200, h: 60 }));
    const root = panel.canvas(theme, { level: levelOf(panel.chart, null), laid: { cards, curves: [] } });
    expect(breathing(root)).toEqual([`reading-${API}`]);
    expect(Boolean(withId(root, `news-${SITE}`))).toBe(true);
  });

  test("breathes and carries its dot on every shape of card", () => {
    const boxes = [{ id: API, kind: "service", isInside: true }, { id: "n:mail", kind: "external" }].map((one) => ({ ...one, label: one.id, x: 0, y: 0, w: 200, h: 60 }));
    const drawn = (laid) => chartView({ t: theme, laid: { cards: boxes, bands: [], ...laid }, selected: null, reading: new Set([API, "n:mail"]), news: new Set([API]), levelKey: "1" });
    for (const laid of [{ curves: [] }, { lines: [], width: 500, height: 300 }]) {
      const root = drawn(laid);
      expect(breathing(root)).toEqual([`reading-${API}`, "reading-n:mail"]);
      expect(Boolean(withId(root, `news-${API}`))).toBe(true);
      expect(withId(root, "news-n:mail")).toBeUndefined();
    }
  });
});

describe("the Explain button", () => {
  const off = { isOn: false, counts: null, onToggle() {} };
  const ids = (root) => allIn(root).flatMap((one) => called(one, "id").map(([id]) => id)).filter((id) => id === "explain" || id === "details-impact");

  test("stands before Show impact and starts the explanation", async () => {
    await pick(API);
    expect(ids(details(off))).toEqual(["explain", "details-impact"]);
    expect(wordsIn(withId(details(off), "explain"))).toEqual(["Explain", "e"]);
    click(details(off), "explain", cx);
    await settle();
    expect(ranScript(START_ASK).length).toBe(1);
    expect(ids(details(off))).toEqual(["details-impact"]);
  });

  test("keeps its place unseen until the panel knows whether the card is explained", async () => {
    panel.selected = API;
    const early = withId(details(off), "explain");
    expect(called(early, "opacity")).toEqual([[0]]);
    expect(called(early, "on_click")).toEqual([]);
    await pick(API);
    expect(called(withId(details(off), "explain"), "opacity")).toEqual([]);
    explained(API);
    await pick(API);
    expect(ids(details(off))).toEqual(["details-impact"]);
  });

  test("stays above the impact list, where Show impact goes", async () => {
    await pick(API);
    const section = { title: "Impact of Server", direction: "usedBy", counts: { parts: 1, files: 2 }, groups: [], elsewhere: [], tests: null };
    const words = wordsIn(details({ isOn: true, counts: section.counts, section, onToggle() {} }));
    expect(words.indexOf("Explain")).toBeGreaterThan(-1);
    expect(words.indexOf("Explain")).toBeLessThan(words.indexOf("Impact of Server"));
    expect(words).not.toContain("Hide impact");
  });

  test("offers another try with the reason when it could not start", async () => {
    await pick(API);
    answersTo[START_ASK] = () => {
      throw new Error("bun is not there");
    };
    click(details(off), "explain", cx);
    await settle();
    answersTo[START_ASK] = () => "started";
    expect(wordsIn(withId(details(off), "explain"))).toEqual(["Try again", "e"]);
    expect(wordsIn(details(off))).toContain("Not explained: bun is not there");
  });

  test("is not there for a project on another machine", async () => {
    panel.place = { on: "far" };
    await pick(API);
    expect(ids(details(off))).toEqual(["details-impact"]);
  });
});

describe("an explanation", () => {
  const start = async () => {
    await pick(API);
    panel.explainSoon(cx, true);
    await settle();
  };

  test("breathes from the click on, before it has started", async () => {
    await pick(API);
    answersTo[START_ASK] = () => new Promise(() => {});
    panel.explainSoon(cx, true);
    await settle();
    answersTo[START_ASK] = () => "started";
    expect([...panel.cardsRead()]).toEqual([API]);
    expect(breathing(details())).toContain("explaining-dot");
  });

  test("breathes with a Stop that puts Explain back", async () => {
    await start();
    expect(wordsIn(details())).toContain("Your Claude explains Server");
    expect([...panel.cardsRead()]).toEqual([API]);
    explaining(API);
    await pass(POLL);
    click(details(), "explaining-stop", cx);
    await settle();
    expect(ranScript(STOP_ASK)).toEqual([["71"]]);
    expect(panel.explanation).toEqual({ card: API, status: "none" });
    expect([...panel.cardsRead()]).toEqual([]);
    explaining(API, { status: "stopped" });
    await pass(POLL * 2);
    expect(panel.explanation.status).toBe("none");
  });

  test("goes on with another card picked, leaves news, and is shown once picked", async () => {
    await start();
    explaining(API);
    await pick(SITE);
    await pass(POLL);
    expect([...panel.cardsRead()]).toEqual([API]);
    expect(panel.explanation).toEqual({ card: SITE, status: "none" });
    explained(API);
    await pass(POLL);
    expect([...panel.cardsRead()]).toEqual([]);
    expect([...panel.cardsWithNews()]).toEqual([API]);
    expect(panel.explanation).toEqual({ card: SITE, status: "none" });
    await pick(API);
    expect(panel.explanation).toMatchObject({ status: "done", answer: "It answers." });
    expect([...panel.cardsWithNews()]).toEqual([]);
  });

  test("fades in on the card it is about", async () => {
    await start();
    explained(API);
    await pass(POLL);
    const shown = () => called(withId(details(), `explained-body-${API}`), "opacity")[0][0];
    expect(shown()).toBe(0);
    await pass(100);
    expect(shown()).toBe(1);
    expect(timers).toEqual([]);
  });

  test("one found running is followed too, once", async () => {
    explaining(API);
    await pick(API);
    await pick(SITE);
    await pick(API);
    expect(timers.length).toBe(1);
    explained(API);
    await pass(POLL);
    expect(panel.explanation.status).toBe("done");
  });

  test("an older explanation of a changed card is not taken for the new one", async () => {
    explaining(API, { status: "done", answer: "Old.", cards: [], chart: "older", startedAt: at(-60000) });
    await start();
    await pass(POLL);
    expect(panel.explanation.status).toBe("asking");
    await pick(SITE);
    await pick(API);
    expect(panel.explanation).toEqual({ card: API, status: "asking" });
    explained(API);
    await pass(POLL);
    expect(panel.explanation).toMatchObject({ status: "done", answer: "It answers." });
  });

  test("one that never starts is given up, with the reason from its log", async () => {
    answersTo[WHY_NOT_ASKED] = ([, key]) => (key === explainKey(API) ? "ENOSPC: no space left on device" : "");
    await start();
    await pass(15 * 1000);
    expect(panel.explanation.status).toBe("asking");
    await pass(10 * 1000);
    answersTo[WHY_NOT_ASKED] = () => "";
    expect(panel.explanation).toEqual({ card: API, status: "failed", error: "ENOSPC: no space left on device" });
    expect(timers).toEqual([]);
  });

  const LIMIT = "Your Claude's usage limit was reached. It resets at 3pm.";
  const offered = () => [wordsIn(withId(details(), "explain"))[0], wordsIn(details()).find((words) => words.startsWith("Not explained"))];

  test("that fails says why beside Try again, also when you come back to its card", async () => {
    await start();
    explaining(API);
    await pass(POLL);
    explaining(API, { status: "failed", error: LIMIT });
    await pass(POLL);
    expect(offered()).toEqual(["Try again", `Not explained: ${LIMIT}`]);
    expect([...panel.cardsRead()]).toEqual([]);
    await pick(SITE);
    expect(offered()).toEqual(["Explain", undefined]);
    await pick(API);
    expect(offered()).toEqual(["Try again", `Not explained: ${LIMIT}`]);
    click(details(), "explain", cx);
    await settle();
    expect(panel.explanation).toEqual({ card: API, status: "asking" });
    await pass(POLL);
    expect(panel.explanation.status).toBe("asking");
    explained(API);
    await pass(POLL);
    expect(panel.explanation.status).toBe("done");
  });

  const FULL = "ENOSPC: no space left on device";
  const neverBegins = () => (answersTo[WHY_NOT_ASKED] = ([, key]) => (key === explainKey(API) ? FULL : ""));
  const waysToFail = {
    "that never began": async () => {
      neverBegins();
      await start();
      await pass(25 * 1000);
      expect(offered()).toEqual(["Try again", `Not explained: ${FULL}`]);
      await pick(SITE);
    },
    "that never began, with another card picked by then": async () => {
      neverBegins();
      await start();
      await pick(SITE);
      await pass(25 * 1000);
    },
    "that could not start": async () => {
      answersTo[START_ASK] = () => {
        throw new Error(FULL);
      };
      await start();
      answersTo[START_ASK] = () => "started";
      await pick(SITE);
    },
  };
  for (const [name, fail] of Object.entries(waysToFail)) {
    test(`${name} still says why when you come back to its card, until you try again`, async () => {
      explaining(API, { status: "failed", error: LIMIT, startedAt: at(-60000) });
      await fail();
      answersTo[WHY_NOT_ASKED] = () => "";
      expect(offered()).toEqual(["Explain", undefined]);
      await pick(API);
      expect(offered()).toEqual(["Try again", `Not explained: ${FULL}`]);
      click(details(), "explain", cx);
      await settle();
      expect(panel.explanation).toEqual({ card: API, status: "asking" });
      explaining(API, { status: "stopped" });
      await pass(POLL);
      await pick(SITE);
      await pick(API);
      expect(offered()).toEqual(["Explain", undefined]);
    });
  }

  test("that began after it was given up is shown, not why it was", async () => {
    neverBegins();
    await start();
    await pass(25 * 1000);
    await pick(SITE);
    explained(API);
    await pick(API);
    expect(panel.explanation).toMatchObject({ status: "done", answer: "It answers." });
    explaining(API, { status: "failed", error: LIMIT });
    await pick(API);
    expect(offered()).toEqual(["Try again", `Not explained: ${LIMIT}`]);
  });

  test("that you stopped, or that is about an older chart, goes back to Explain", async () => {
    explaining(API, { status: "stopped" });
    await pick(API);
    expect(offered()).toEqual(["Explain", undefined]);
    explaining(API, { status: "done", answer: "Old.", cards: [], chart: "older" });
    await pick(API);
    expect(offered()).toEqual(["Explain", undefined]);
  });
});

describe("the question box", () => {
  test("says what the question is about and asks nothing while empty", async () => {
    await pick(API);
    expect(wordsIn(withId(box(), "ask-subject"))).toEqual(["About", "Server"]);
    expect(called(withId(box(), "ask"), "on_click")).toEqual([]);
    field.words = "  \n ";
    expect(called(withId(box(), "ask"), "on_click")).toEqual([]);
    field.words = "Why?";
    click(box(), "ask", cx);
    expect(panel.asks[0]).toMatchObject({ question: "Why?", card: API });
  });

  test("↵ asks through its own key, and ⇧↵ only starts a new line", () => {
    const [key] = ASK_KEYS;
    expect(key).toMatchObject({ keystroke: "enter", context: `${called(withId(box(), "ask-box"), "key_context")[0][0]} > Input` });
    field.words = "Why?";
    panel.submitted({ shift: true }, cx);
    expect(panel.asks).toEqual([]);
    const [name, act] = called(withId(box(), "ask-box"), "on_action")[0];
    expect(name).toBe(key.action);
    act({}, cx);
    expect(panel.asks.length).toBe(1);
    field.words = "And then?";
    panel.submitted({ shift: false }, cx);
    expect(panel.asks.length).toBe(2);
  });

  test("a suggestion fills the box and asks nothing", async () => {
    await pick(API);
    click(box(), "ask-suggestion-1", cx);
    expect(field).toMatchObject({ words: "How does it work?", range: { start: 17, end: 17 }, focused: 1 });
    expect(panel.asks).toEqual([]);
    expect(Boolean(withId(box(), "ask-suggestion-0"))).toBe(true);
  });

  test("suggestions go once something else is typed or asked", async () => {
    await pick(API);
    field.words = "My own";
    expect(withId(box(), "ask-suggestion-0")).toBeUndefined();
    field.words = "";
    panel.asks = [{ id: "1", question: "Why?", card: API, status: "done" }];
    expect(withId(box(), "ask-suggestion-0")).toBeUndefined();
    await pick(SITE);
    expect(Boolean(withId(box(), "ask-suggestion-0"))).toBe(true);
  });

  test("suggestions fit a level, a card and an outside service", () => {
    const first = (one) => suggestionsFor({ words: "", ...one })[0];
    expect(first({ isCard: false, kind: "library" })).toBe("How does it fit together?");
    expect(first({ isCard: true, kind: "file" })).toBe("What breaks if it changes?");
    expect(first({ isCard: true, kind: "external" })).toBe("What do we use it for?");
  });

  test("is one row without suggestions in a low side panel, and grows again when dragged higher", async () => {
    await pick(API);
    panel.fitQuestion();
    panel.resized({ width: 460, height: 600 }, cx);
    expect(wordsIn(withId(box(), "ask-subject"))).toEqual(["Server"]);
    expect(withId(box(), "ask-suggestion-0")).toBeUndefined();
    panel.resized({ width: 460, height: 700 }, cx);
    panel.keepDetailsSize("height", 400, cx);
    expect(wordsIn(withId(box(), "ask-subject"))).toEqual(["About", "Server"]);
    expect(field.rows).toEqual([[1, 5], [1, 1], [1, 5]]);
  });

  test("a project on another machine only says why there is no asking", () => {
    panel.place = { on: "far" };
    expect(wordsIn(box())).toEqual(["Asking about a chart needs the project on this computer."]);
  });
});
