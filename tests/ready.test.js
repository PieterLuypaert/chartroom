import { describe, expect, test } from "bun:test";
import "./fake-herdr.js";

const { explainKey } = await import("../mods/chartroom/find.js");
const { isWaiting, messageFor, outcomeOf, recordOf, waitingKey, withoutWaiting, withTarget, withWaiting } = await import("../mods/chartroom/ready.js");

const SINCE = Date.parse("2026-12-24T12:00:00Z");
const after = (seconds) => new Date(SINCE + seconds * 1000).toISOString();
const chart = { kind: "chart", folder: "/code/tide", label: "tide", since: SINCE };
const explain = { kind: "explain", folder: "/code/tide", label: "Tide tables", card: "n:server", focus: null, name: "Server", since: SINCE };
const ask = { kind: "ask", folder: "/code/tide", label: "Tide tables", id: "17", question: "What does this part do?", card: null, focus: "server", since: SINCE };
const found = (record, more = {}) => ({ state: "idle", record: record && { startedAt: after(1), ...record }, log: "", name: null, ...more });
const now = SINCE + 60 * 1000;

describe("the list of what is on its way", () => {
  test("holds one drawing per project, one explanation per card and every question", () => {
    const others = [explain, { ...explain, card: "n:web" }, ask, { ...ask, id: "18" }, { ...chart, folder: "/code/ferry" }];
    const all = [chart, ...others].reduce(withWaiting, []);
    expect(all).toHaveLength(6);
    const again = { ...chart, since: SINCE + 1 };
    expect(withWaiting(all, again)).toEqual([...others, again]);
  });

  test("knows a project by its folder however its accents are written", () => {
    expect(waitingKey({ ...chart, folder: "/code/privé".normalize("NFD") })).toBe(waitingKey({ ...chart, folder: "/code/privé".normalize("NFC") }));
  });

  test("a drawing started again is not taken off by the one before it", () => {
    const again = { ...chart, since: SINCE + 1 };
    expect([isWaiting([again], chart), isWaiting([again], again)]).toEqual([false, true]);
    expect([withoutWaiting([again], chart), withoutWaiting([again], again)]).toEqual([[again], []]);
  });

  test("names the file each one ends in", () => {
    expect([chart, explain, ask].map(recordOf)).toEqual(["progress.json", `explains/${explainKey("n:server")}.json`, "asks/17.json"]);
  });
});

describe("what became of it", () => {
  test("a drawing is waited for while it runs, and is done, stopped or failed after", () => {
    expect(outcomeOf(chart, found({ step: "describe" }, { state: "running" }), now)).toBeNull();
    expect(outcomeOf(chart, found({ step: "done", isUpdate: false }, { name: "Tide tables" }), now)).toEqual({ end: "done", name: "Tide tables", isUpdate: false });
    expect(outcomeOf(chart, found({ step: "done", isUpdate: true }), now).isUpdate).toBe(true);
    expect(outcomeOf(chart, found({ step: "stopped" }), now)).toEqual({ end: "stopped" });
    expect(outcomeOf(chart, found({ step: "failed", error: "no code" }, { log: "a trace" }), now)).toMatchObject({ end: "failed", why: "no code" });
    expect(outcomeOf(chart, found({ step: "describe" }), now)).toMatchObject({ end: "failed", why: "It ended before it was done." });
  });

  test("what the last one left behind does not count, and one that never begins is given up", () => {
    const old = { state: "idle", record: { startedAt: after(-1), step: "done", status: "done" }, log: "", name: null };
    for (const one of [chart, explain, ask]) {
      for (const look of [old, found(null)]) {
        expect(outcomeOf(one, look, SINCE + 19 * 1000)).toBeNull();
        expect(outcomeOf(one, look, SINCE + 21 * 1000)).toEqual({ end: "failed", why: "It ended before it began." });
      }
    }
    expect(outcomeOf(chart, { ...old, log: "bun: no such file" }, now).why).toBe("bun: no such file");
  });

  test("an answer is waited for, up to 31 minutes", () => {
    for (const one of [explain, ask]) {
      expect(outcomeOf(one, found({ status: "asking" }), now)).toBeNull();
      expect(outcomeOf(one, found({ status: "done" }), now)).toEqual({ end: "done" });
      expect(outcomeOf(one, found({ status: "stopped" }), now)).toEqual({ end: "stopped" });
      expect(outcomeOf(one, found({ status: "failed", error: "out of calls" }), now)).toEqual({ end: "failed", why: "out of calls" });
      expect(outcomeOf(one, found({ status: "asking" }), SINCE + 32 * 60 * 1000)).toMatchObject({ end: "failed" });
    }
  });

  test("a project that is gone is let go", () => {
    expect(outcomeOf(chart, { state: "gone", record: null, log: "", name: null }, SINCE)).toEqual({ end: "stopped" });
  });
});

describe("the words of the message", () => {
  const titleOf = (one, outcome) => messageFor(one, outcome).title;

  test("say what is ready and name it", () => {
    expect(messageFor(chart, { end: "done", name: "Tide tables" })).toEqual({ title: "The chart of Tide tables is ready", body: "Click to open it.", level: "success" });
    expect(titleOf(chart, { end: "done", name: "Tide tables", isUpdate: true })).toBe("The chart of Tide tables is up to date");
    expect(titleOf(chart, { end: "done", name: null })).toBe("The chart of tide is ready");
    expect(messageFor(explain, { end: "done" })).toEqual({ title: "Your Claude explained Server", body: "On the chart of Tide tables. Click to read it.", level: "success" });
    expect(titleOf(ask, { end: "done" })).toBe('Your Claude answered "What does this part do?"');
  });

  test("say why it is not, as a sentence on one line", () => {
    expect(messageFor(chart, { end: "failed", why: "there is no code\nhere to chart" })).toEqual({ title: "The chart of tide is not finished", body: "There is no code here to chart", level: "warning" });
    expect(titleOf(explain, { end: "failed", why: "x" })).toBe("Your Claude could not explain Server");
    expect(titleOf(ask, { end: "failed", why: "x" })).toBe('Your Claude could not answer "What does this part do?"');
  });

  test("a long question is cut, on one line", () => {
    const title = titleOf({ ...ask, question: `Why\n${"so long ".repeat(40)}` }, { end: "done" });
    expect(title).toMatch(/^Your Claude answered "Why so long .*…"$/);
    expect(title.length).toBeLessThan(110);
  });
});

test("every message has a number of its own, and only the last twenty are kept", () => {
  let all = [];
  for (let at = 0; at < 25; at += 1) all = withTarget(all, { ...ask, isTab: true, space: "s1" });
  expect([all.length, all[0].number, all.at(-1).number]).toEqual([20, 6, 25]);
  expect(all.at(-1)).toEqual({ number: 25, kind: "ask", folder: "/code/tide", label: "Tide tables", card: null, focus: "server", ask: "17", isTab: true, space: "s1" });
  expect(withTarget([], { ...chart, isTab: false, space: null })[0]).toMatchObject({ number: 1, card: null, focus: null, ask: null });
});
