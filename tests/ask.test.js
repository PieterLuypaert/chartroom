import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readChart } from "../mods/chartroom/model.js";
import { askPrompt, checkAnswer, KEPT, KEPT_EACH, MAX_EARLIER } from "../draw/ask.js";
import { CALL_OFF, explainKey, stopMark } from "../mods/chartroom/find.js";

const fixture = join(import.meta.dir, "tide-tables.json");
const chart = readChart(readFileSync(fixture, "utf8"));
const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-ask-")));
const project = join(work, "tide-tables");
const fakeClaude = join(work, "claude");
const claudeLog = join(work, "claude.log");

function ask(id, question, flags = []) {
  const run = Bun.spawnSync(["bun", join(import.meta.dir, "..", "draw", "ask.js"), project, String(id), JSON.stringify(question)], {
    env: { ...process.env, CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: claudeLog, FAKE_CLAUDE_FAIL: flags.includes("fail") ? "1" : "" },
  });
  return { code: run.exitCode, record: JSON.parse(readFileSync(join(project, ".chartroom", "asks", `${id}.json`), "utf8")) };
}

beforeAll(() => {
  writeFileSync(fakeClaude, `#!/bin/sh\nexec bun ${join(import.meta.dir, "fake-claude.js")} "$@"\n`);
  chmodSync(fakeClaude, 0o755);
  mkdirSync(join(project, ".chartroom"), { recursive: true });
  copyFileSync(fixture, join(project, ".chartroom", "chart.json"));
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe("askPrompt", () => {
  test("gives Claude the app's parts with the ids to name them by, and the question", () => {
    const prompt = askPrompt(chart, { question: "Where do tides come from?", card: null, focus: null });
    expect(prompt).toContain("CARD n:api  Server — service. Answers the website and the jobs.");
    expect(prompt).toContain("CARD n:api.routes  Requests — feature, in n:api.");
    expect(prompt.endsWith("Question: Where do tides come from?")).toBe(true);
  });

  test("adds the card asked about: its files, what it uses and what uses it", () => {
    const prompt = askPrompt(chart, { question: "What breaks if it goes?", card: "n:api.routes", focus: "api" });
    expect(prompt).toContain("The question is about this card: CARD n:api.routes  Requests");
    expect(prompt).toContain("CARD f:api/src/routes/tides.ts  Tide times — The tides of one port.");
    expect(prompt).toContain("It uses:\n  Storage (n:api.store)");
    expect(prompt).toContain("It is used by:\n  Website (n:site): GET /tides/:port, GET /ports");
  });

  test("names the part a question is asked inside, with its files, the parts in it and what is around it", () => {
    const routes = askPrompt(chart, { question: "Where do I start reading?", card: null, focus: "api.routes" });
    expect(routes).toContain("The question is asked inside this part, and is about it: CARD n:api.routes  Requests");
    expect(routes).toContain("Its own files:\nCARD f:api/src/routes/");
    expect(routes).toContain("CARD f:api/src/routes/tides.ts  Tide times — The tides of one port.");
    expect(routes).toContain("It uses:\n  Storage (n:api.store)");
    const api = askPrompt(chart, { question: "Where do I start reading?", card: null, focus: "api" });
    expect(api).toContain("The question is asked inside this part, and is about it: CARD n:api  Server");
    const inside = [...chart.nodes.values()].filter((node) => node.parent === "api");
    expect(inside.length).toBeGreaterThan(1);
    expect(api).toContain(`The parts in it: ${inside.map((node) => `${node.label} (n:${node.id})`).join(", ")}`);
  });

  test("is about the whole app at the top level, and inside a part that is gone from the chart", () => {
    const whole = askPrompt(chart, { question: "?", card: null, focus: null });
    expect(whole).not.toContain("The question is");
    expect(askPrompt(chart, { question: "?", card: null, focus: "gone" })).toBe(whole);
  });

  test("is about the card picked inside a part, not about that part", () => {
    expect(askPrompt(chart, { question: "?", card: "n:api.routes", focus: "api" })).not.toContain("asked inside this part");
  });

  test("tells of a card around a part all that its own level shows, and inside which part it was asked", () => {
    const about = (focus) => askPrompt(chart, { question: "What breaks if it changes?", card: "n:api", focus }).split("\n");
    const [atTheTop, besideWebsite] = [about(null), about("site")];
    expect(atTheTop).toContain("It is used by:");
    const inside = besideWebsite.filter((line) => line.startsWith("It is asked while looking inside this part: CARD n:site  Website"));
    expect(inside).toHaveLength(1);
    expect(besideWebsite.filter((line) => line !== inside[0])).toEqual(atTheTop);
    expect(atTheTop.join("\n")).not.toContain("while looking inside");
    expect(askPrompt(chart, { question: "?", card: "n:api", focus: "site", explain: true })).toBe(askPrompt(chart, { question: "?", card: "n:api", focus: null }));
  });

  test("lists a file's endpoints", () => {
    expect(askPrompt(chart, { question: "?", card: "f:api/src/routes/tides.ts", focus: "api.routes" })).toContain("Its endpoints:\n  GET /tides/:port — Tides of a port");
  });
});

describe("askPrompt for a reply", () => {
  const about = { question: "And what uses it most?", card: "n:api", focus: null };
  const earlier = [{ question: "What does it do?", answer: "It serves the tides." }, { question: "Since when?", answer: "Since spring." }];

  test("gives the conversation so far, the oldest first, between the chart and the question", () => {
    const lines = askPrompt(chart, { ...about, earlier }).split("\n");
    const at = (words) => lines.findIndex((line) => line.startsWith(words));
    expect(lines.filter((line) => line.startsWith("Earlier"))).toEqual(["Earlier question: What does it do?", "Earlier answer: It serves the tides.", "Earlier question: Since when?", "Earlier answer: Since spring."]);
    expect(at("The question is about this card")).toBeLessThan(at("The question goes on from this conversation"));
    expect(at("The question goes on from this conversation")).toBeLessThan(at("Earlier question"));
    expect(lines.at(-1)).toBe("Question: And what uses it most?");
  });

  test("says nothing of a conversation when there is none", () => {
    expect(askPrompt(chart, { ...about, earlier: [] })).toBe(askPrompt(chart, about));
    expect(askPrompt(chart, about)).not.toContain("conversation");
  });
});

describe("checkAnswer", () => {
  test("keeps the cards the chart has, once each, and trims the answer", () => {
    expect(checkAnswer(chart, { answer: " Yes. ", cards: ["n:api", "f:jobs/fetch.py", "n:api", "n:gone", "f:gone.ts"] })).toEqual({ answer: "Yes.", cards: ["n:api", "f:jobs/fetch.py"] });
  });
});

describe("draw/ask.js", () => {
  test("answers with Claude's words and the cards it names that the chart has", () => {
    const { code, record } = ask(1001, { question: "What does the server do?", card: "n:api", focus: null });
    expect(code).toBe(0);
    expect(record).toMatchObject({ id: "1001", question: "What does the server do?", card: "n:api", status: "done", answer: "It is about n:site and n:site.pages.", cards: ["n:site", "n:site.pages"] });
    expect(readFileSync(claudeLog, "utf8")).toContain("ask What does the server do?");
  });

  test("says why there is no answer when Claude cannot give one", () => {
    const { code, record } = ask(1002, { question: "Anything?" }, ["fail"]);
    expect(code).toBe(1);
    expect(record).toMatchObject({ status: "failed", error: expect.stringContaining("Not logged in") });
  });

  test("asks on the model chosen, and on the person's default with none, and keeps which", () => {
    expect(ask(1003, { question: "On Opus?", card: null, focus: null, model: "claude-opus-5-5" }).record).toMatchObject({ status: "done", model: "claude-opus-5-5" });
    expect(ask(1004, { question: "On the default?", card: null, focus: null }).record).toMatchObject({ status: "done", model: null });
    const log = readFileSync(claudeLog, "utf8");
    expect(log).toContain("ask On Opus? [on claude-opus-5-5]");
    expect(log).toContain("ask On the default? [on default]");
  });

  test("refuses a model it does not know, without asking", () => {
    const { code, record } = ask(1005, { question: "On what?", card: null, focus: null, model: "gpt-9" });
    expect(code).toBe(1);
    expect(record).toMatchObject({ status: "failed", error: '"gpt-9" is not a model the Chartroom asks on' });
    expect(readFileSync(claudeLog, "utf8")).not.toContain("ask On what?");
  });

  describe("a reply", () => {
    const asked = () => readFileSync(claudeLog, "utf8").trim().split("\n").at(-1);
    const about = { card: "n:api", focus: null };

    test("goes with the questions before it, and keeps which answer it follows", () => {
      ask(1101, { ...about, question: "One?" });
      expect(asked()).toBe("ask One? [on default]");
      expect(ask(1102, { ...about, question: "Two?", follows: "1101" }).record).toMatchObject({ status: "done", question: "Two?", follows: "1101" });
      expect(asked()).toBe("ask Two? [on default] after One?");
      expect(ask(1103, { ...about, question: "Alone?" }).record).not.toHaveProperty("follows");
      expect(asked()).toBe("ask Alone? [on default]");
    });

    test("goes with no more than the last few", () => {
      expect(MAX_EARLIER).toBe(3);
      ask(1104, { ...about, question: "Three?", follows: "1102" });
      ask(1105, { ...about, question: "Four?", follows: "1104" });
      ask(1106, { ...about, question: "Five?", follows: "1105" });
      expect(asked()).toBe("ask Five? [on default] after Two? after Three? after Four?");
    });

    test("fails saying so when the answer it follows is gone or is none, without asking", () => {
      const before = asked();
      ask(1107, { ...about, question: "Failed?" }, ["fail"]);
      for (const follows of ["999", "1107"]) {
        const { code, record } = ask(1108, { ...about, question: "And?", follows });
        expect(code).toBe(1);
        expect(record).toMatchObject({ status: "failed", error: "the answer it replies to is gone" });
      }
      expect(ask(1109, { ...about, question: "And?", follows: "../chart" }).record.error).toBe('"../chart" is no answer to reply to');
      expect(asked()).toBe(before);
    });
  });

  describe("keeping answers", () => {
    const dir = join(project, ".chartroom", "asks");
    const kept = () => readdirSync(dir).filter((name) => name.endsWith(".json")).map((name) => parseInt(name, 10)).sort((a, b) => a - b);
    const put = (ids, about) => ids.forEach((id) => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id: String(id), status: "done", ...about })));
    const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const empty = () => readdirSync(dir).forEach((name) => rmSync(join(dir, name)));

    test("keeps each card's and each level's newest eight, so asking about one never pushes another's out", () => {
      empty();
      put(range(1, 12), { card: "n:api", focus: null });
      put(range(13, 15), { card: "n:site", focus: null });
      put(range(16, 25), { card: null, focus: null });
      put([26, 27], { card: null, focus: "api" });
      writeFileSync(join(dir, "28.json"), "{half written");
      ask(2000, { question: "And the site?", card: "n:site", focus: null });
      expect(KEPT_EACH).toBe(8);
      expect(kept()).toEqual([...range(5, 12), 13, 14, 15, ...range(18, 25), 26, 27, 28, 2000]);
    });

    test("counts a conversation as one, and keeps or drops it whole", () => {
      empty();
      put([1], { card: "n:api", focus: null });
      put([2, 3], { card: "n:api", focus: null, follows: "1" });
      put(range(4, 9), { card: "n:api", focus: null });
      put([10], { card: "n:api", focus: null, follows: "4" });
      ask(3000, { question: "And then?", card: "n:api", focus: null, follows: "3" });
      expect(kept()).toEqual([...range(1, 10), 3000]);
      put([3001], { card: "n:api", focus: null });
      ask(3002, { question: "Something new", card: "n:api", focus: null });
      expect(kept()).toEqual([1, 2, 3, 4, ...range(6, 10), 3000, 3001, 3002]);
    });

    test("never drops a part of a conversation to stay under KEPT, nor the one just answered", () => {
      empty();
      range(1, KEPT - 1).forEach((id) => put([id], { card: `n:part-${id}`, focus: null, ...(id === 2 && { card: "n:part-1", follows: "1" }) }));
      ask(8000, { question: "One more", card: "n:api", focus: null });
      expect(kept()).toEqual([...range(1, KEPT - 1), 8000]);
      ask(8001, { question: "One more", card: "n:site", focus: null });
      expect(kept()).toEqual([...range(3, KEPT - 1), 8000, 8001]);
      empty();
      range(1, KEPT + 5).forEach((id) => put([id], { card: "n:api", focus: null, ...(id > 1 && { follows: String(id - 1) }) }));
      ask(9000, { question: "Still going", card: "n:api", focus: null, follows: String(KEPT + 5) });
      expect(kept()).toEqual([...range(1, KEPT + 5), 9000]);
    });

    test("keeps no more than KEPT in all, the newest", () => {
      empty();
      range(1, KEPT + 5).forEach((id) => put([id], { card: `n:part-${id}`, focus: null }));
      ask(9000, { question: "One more", card: "n:api", focus: null });
      expect(kept()).toEqual([...range(7, KEPT + 5), 9000]);
    });
  });
});

describe("draw/ask.js explaining a card", () => {
  test("keeps the explanation under the card's key, with the chart it was made for", async () => {
    const { explainKey } = await import("../mods/chartroom/find.js");
    const key = explainKey("n:api");
    const run = Bun.spawnSync(["bun", join(import.meta.dir, "..", "draw", "ask.js"), project, key, JSON.stringify({ explain: true, card: "n:api", focus: null })], { env: { ...process.env, CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: claudeLog } });
    expect(run.exitCode).toBe(0);
    const record = JSON.parse(readFileSync(join(project, ".chartroom", "explains", `${key}.json`), "utf8"));
    expect(record).toMatchObject({ id: key, card: "n:api", explain: true, status: "done", cards: ["n:site", "n:site.pages"] });
    expect(record.question).toContain("Explain this card");
  });

  test("explains on its own model, whatever model a question would be asked on", async () => {
    const { explainKey } = await import("../mods/chartroom/find.js");
    const key = explainKey("n:jobs");
    const run = Bun.spawnSync(["bun", join(import.meta.dir, "..", "draw", "ask.js"), project, key, JSON.stringify({ explain: true, card: "n:jobs", focus: null, model: "opus" })], { env: { ...process.env, CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: claudeLog, CHARTROOM_DESCRIBE_MODEL: "" } });
    expect(run.exitCode).toBe(0);
    expect(JSON.parse(readFileSync(join(project, ".chartroom", "explains", `${key}.json`), "utf8")).model).toBe("sonnet");
    expect(readFileSync(claudeLog, "utf8").trim().split("\n").at(-1)).toEndWith("[on sonnet]");
  });

  test("refuses an explanation under another card's key", () => {
    const run = Bun.spawnSync(["bun", join(import.meta.dir, "..", "draw", "ask.js"), project, "abc", JSON.stringify({ explain: true, card: "n:api" })], { env: { ...process.env, CHARTROOM_CLAUDE: fakeClaude } });
    expect(run.exitCode).not.toBe(0);
  });
});

describe("draw/ask.js stopped while Claude reads", () => {
  test("ends as stopped, not as failed by the stop, however soon claude is gone", async () => {
    const claude = join(work, "quick-claude");
    const begun = join(work, "begun");
    mkdirSync(begun);
    writeFileSync(claude, `#!/bin/sh\n: >"${begun}/$$"\nexec sleep 30\n`);
    chmodSync(claude, 0o755);
    const ids = Array.from({ length: 6 }, (_, at) => String(910000 + at));
    const asked = ids.map((id) => Bun.spawn(["bun", join(import.meta.dir, "..", "draw", "ask.js"), project, id, JSON.stringify({ question: "Why?", focus: `level-${id}` })], { env: { ...process.env, CHARTROOM_CLAUDE: claude }, stdout: "ignore", stderr: "ignore" }));
    while (readdirSync(begun).length < ids.length) await Bun.sleep(10);
    for (const one of asked) one.kill();
    await Promise.all(asked.map((one) => one.exited));
    const ends = ids.map((id) => JSON.parse(readFileSync(join(project, ".chartroom", "asks", `${id}.json`), "utf8"))).map(({ status, error }) => [status, error]);
    expect(ends).toEqual(ids.map(() => ["stopped", undefined]));
  });
});

describe("draw/ask.js called off before it began", () => {
  const logged = () => (existsSync(claudeLog) ? readFileSync(claudeLog, "utf8") : "");
  const callOff = (mark) => Bun.spawnSync(["sh", "-c", CALL_OFF, "off", project, mark]).exitCode;
  const isMarked = (mark) => existsSync(join(project, ".chartroom", "asks", `${mark}.stop`));
  const start = (id, payload) => Bun.spawnSync(["bun", join(import.meta.dir, "..", "draw", "ask.js"), project, id, JSON.stringify(payload)], { env: { ...process.env, CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: claudeLog } });
  const kept = (path) => JSON.parse(readFileSync(join(project, ".chartroom", path), "utf8"));

  test("asks Claude nothing, and keeps the question as stopped", () => {
    const before = logged();
    expect(callOff("900001")).toBe(0);
    expect(start("900001", { question: "What breaks?" }).exitCode).toBe(0);
    expect([logged(), kept("asks/900001.json").status, isMarked("900001")]).toEqual([before, "stopped", false]);
  });

  test("asks Claude for no explanation, keeps the one from before, and makes the next one", () => {
    const [card, key] = ["n:api", explainKey("n:api")];
    expect(start(key, { explain: true, card, since: 1 }).exitCode).toBe(0);
    const [before, made] = [logged(), kept(`explains/${key}.json`)];
    expect(made.status).toBe("done");
    expect(callOff(stopMark(key, 2))).toBe(0);
    expect(start(key, { explain: true, card, since: 2 }).exitCode).toBe(0);
    expect([logged(), kept(`explains/${key}.json`), isMarked(stopMark(key, 2))]).toEqual([before, made, false]);
    callOff(stopMark(key, 2));
    expect(start(key, { explain: true, card, since: 3 }).exitCode).toBe(0);
    expect(logged()).not.toBe(before);
    expect(kept(`explains/${key}.json`).startedAt > made.startedAt).toBe(true);
  });
});
