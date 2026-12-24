import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import { explainKey, FIND_ASKS, FIND_EXPLAIN, START_ASK, STOP_ASK } from "../mods/chartroom/find.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, click, element, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { Asking, settled } = await import("../mods/chartroom/asking.js");
const { ASK_KEYS, askBox, suggestionsFor } = await import("../mods/chartroom/asking-view.js");
const { chartView } = await import("../mods/chartroom/chart.js");
const { DetailsView } = await import("../mods/chartroom/details-view.js");
const { Levels } = await import("../mods/chartroom/levels.js");
const { Viewport } = await import("../mods/chartroom/viewport.js");

const text = readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8");
const theme = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent", "solid", "solid_foreground", "working", "blocked"].map((name) => [name, `#${name}`]));
const START = Date.parse("2026-01-01T10:00:00Z");
const POLL = 1500;
const API = "n:api";
const SITE = "n:site";

class Panel {}
for (const mixin of [Viewport, Levels, DetailsView, Asking]) {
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
};
const ranScript = (script) => ran.filter((one) => one.script === script).map((one) => one.args);

function explaining(card, more = {}) {
  explains.set(explainKey(card), { id: explainKey(card), card, status: "asking", pid: 71, startedAt: at(clock), model: "sonnet", ...more });
}
const explained = (card) => explaining(card, { status: "done", answer: "It answers.", cards: [], chart: panel.chart.meta.generatedAt ?? null });

beforeEach(() => {
  resetHerdr();
  Object.assign(globalThis, { localStorage: { getItem: () => null, setItem() {} }, window: { paint_path: () => element("path") } });
  [asks, explains, ran, timers, clock] = [[], new Map(), [], [], 0];
  setSystemTime(new Date(START));
  herdr.exec = async (_command, [, script, , ...args]) => {
    ran.push({ script, args });
    return { code: 0, stdout: await answersTo[script](args), stderr: "" };
  };
  field = { words: "", rows: [], focused: 0 };
  panel = Object.assign(new Panel(), {
    chart: readChart(text), folder: "/tide", place: { on: null }, asks: [], asksFolder: "/tide", waitingFor: null, shownAnswer: null, isTyping: false,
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

  test("a question whose process died long ago counts as failed", () => {
    const record = { status: "asking", startedAt: at() };
    expect(settled(record, START + 30 * 60 * 1000)).toBe(record);
    expect(settled(record, START + 32 * 60 * 1000)).toMatchObject({ status: "failed" });
    expect(settled({ status: "asking" }, START)).toEqual({ status: "asking" });
    expect(settled({ status: "done", startedAt: at() }, START * 2)).toMatchObject({ status: "done" });
    expect(settled(null)).toBeNull();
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
    Object.assign(panel, { laidOnTheWay: (laid) => laid, impactHere: () => null, asks: [{ id: "1", card: API, status: "asking" }] });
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

  test("one that never starts is given up", async () => {
    await start();
    await pass(15 * 1000);
    expect(panel.explanation.status).toBe("asking");
    await pass(10 * 1000);
    expect(panel.explanation).toEqual({ card: API, status: "none" });
    expect(timers).toEqual([]);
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
