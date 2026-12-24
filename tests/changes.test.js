import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildChart, chartText } from "../draw/build.js";
import { changesSince, drawnBefore } from "../draw/changes.js";
import { changesWords, listOn, wordsOnCards } from "../mods/chartroom/changes-model.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, click, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { Changes } = await import("../mods/chartroom/changes.js");
const { changesButton, changesSection } = await import("../mods/chartroom/changes-details.js");

const raw = JSON.parse(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const theme = Object.fromEntries(["background", "hover", "border", "foreground", "muted", "dim", "accent", "done"].map((name) => [name, `#${name}`]));
const chartWith = (changes) => readChart(JSON.stringify({ ...raw, changes }));
const CHANGES = [
  { p: "api/src/routes/tides.ts", c: "changed" },
  { p: "api/src/routes/ports.ts", c: "new" },
  { p: "api/src/index.ts", c: "changed" },
  { p: "jobs/notify.py", c: "moved", from: "jobs/mail.py" },
  { p: "jobs/old.py", c: "gone", name: "Old fetch", n: "jobs" },
  { p: "scripts/seed.ts", c: "gone", name: "Seed", n: null },
];

describe("what changed since the last drawing", () => {
  const file = (path, hash) => ({ path, hash });
  const since = (drawn, files) => changesSince(drawn, files, { nameOf: (path) => `Named ${path}`, ownersOf: (paths) => new Map(paths.map((path) => [path, path.startsWith("api/") ? "api" : null])) });

  test("is nothing for a first drawing, and nothing when no code changed", () => {
    expect(since(null, [file("api/a.ts", "1")])).toEqual([]);
    expect(since({ "api/a.ts": "1" }, [file("api/a.ts", "1")])).toEqual([]);
  });

  test("tells new, changed, moved and removed files apart", () => {
    const drawn = { "api/a.ts": "1", "api/b.ts": "2", "api/c.ts": "3", "api/d.ts": "4", "e.ts": "5" };
    expect(since(drawn, [file("api/a.ts", "1"), file("api/b.ts", "2b"), file("api/n.ts", "9"), file("web/c.ts", "3")])).toEqual([
      { p: "api/b.ts", c: "changed" },
      { p: "api/n.ts", c: "new" },
      { p: "web/c.ts", c: "moved", from: "api/c.ts" },
      { p: "api/d.ts", c: "gone", name: "Named api/d.ts", n: "api" },
      { p: "e.ts", c: "gone", name: "Named e.ts", n: null },
    ]);
  });

  test("takes a copy for new, and one removed file for one move only", () => {
    expect(since({ "a.ts": "1" }, [file("a.ts", "1"), file("b.ts", "1")])).toEqual([{ p: "b.ts", c: "new" }]);
    expect(since({ "a.ts": "1" }, [file("b.ts", "1"), file("c.ts", "1")])).toEqual([{ p: "b.ts", c: "moved", from: "a.ts" }, { p: "c.ts", c: "new" }]);
    expect(since({ "a.ts": "1", "b.ts": "1" }, [file("c.ts", "1"), file("d.ts", "1")])).toEqual([{ p: "c.ts", c: "moved", from: "a.ts" }, { p: "d.ts", c: "moved", from: "b.ts" }]);
  });

  test("calls a file changed when it now holds what a removed one held", () => {
    expect(since({ "a.ts": "1", "b.ts": "2" }, [file("b.ts", "1")]).map((one) => [one.p, one.c])).toEqual([["b.ts", "changed"], ["a.ts", "gone"]]);
  });

  test("takes no empty file for another one that moved", () => {
    const empty = Bun.hash("").toString(16);
    expect(since({ "a/__init__.py": empty }, [file("b/__init__.py", empty)]).map((one) => one.c)).toEqual(["new", "gone"]);
  });

  test("starts from the last finished drawing, also one of an older release", () => {
    const files = { "a.ts": { hash: "1", name: "A", d: "" } };
    expect(drawnBefore(null)).toBeNull();
    expect(drawnBefore({ files })).toEqual({ "a.ts": "1" });
    expect(drawnBefore({ files, isPartial: true })).toBeNull();
    expect(drawnBefore({ files, isPartial: true, drawn: { "a.ts": "0" } })).toEqual({ "a.ts": "0" });
    expect(drawnBefore({ files, drawn: null })).toBeNull();
  });

  test("stands at the end of the chart's file, and only when there is any", () => {
    const parts = { project: { name: "Shop", summary: "" }, parts: [], outside: [], links: [] };
    const scan = { root: "/shop", name: "shop", repos: [], files: [], routes: [], links: [] };
    const built = (changes) => buildChart({ scan, parts, owner: new Map(), described: { files: {}, endpoints: {} }, changes, generatedAt: "2026-12-24T10:00:00.000Z" });
    expect(Object.keys(built([]))).not.toContain("changes");
    expect(chartText(built([]))).toBe(chartText(built(undefined)));
    expect(Object.keys(built(CHANGES)).at(-1)).toBe("changes");
    expect(readChart(chartText(built(CHANGES))).changes).toEqual(CHANGES);
  });
});

describe("on the cards of a level", () => {
  const words = (chart, focus) => Object.fromEntries(wordsOnCards(chart, levelOf(chart, focus)));

  test("is counted on a part, for all that is under it", () => {
    expect(words(chartWith(CHANGES), null)).toEqual({ "n:api": "1 new · 2 changed", "n:jobs": "1 moved · 1 removed" });
    expect(words(chartWith(CHANGES), "api")).toEqual({ "n:api.routes": "1 new · 1 changed", "f:api/src/index.ts": "changed" });
  });

  test("is one word on a file, and nothing on the cards around the level", () => {
    expect(words(chartWith(CHANGES), "api.routes")).toEqual({ "f:api/src/routes/tides.ts": "changed", "f:api/src/routes/ports.ts": "new" });
    expect(words(chartWith(CHANGES), "jobs")).toEqual({ "f:jobs/notify.py": "moved" });
    expect(words(chartWith(CHANGES), "site")).toEqual({});
  });

  test("is one count when more than two kinds would not fit", () => {
    const more = [...CHANGES, { p: "api/src/gone.ts", c: "gone", name: "Gone", n: "api" }];
    expect(words(chartWith(more), null)["n:api"]).toBe("4 changes");
    expect([changesWords(1), changesWords(1234)]).toEqual(["1 change", "1,234 changes"]);
  });

  test("is nothing on a chart of an older release", () => {
    const chart = readChart(JSON.stringify(raw));
    expect([chart.changes, words(chart, null), listOn(chart, levelOf(chart, null)).count]).toEqual([[], {}, 0]);
  });

  test("leaves out a part the chart does not have", () => {
    const chart = chartWith([{ p: "x/y.ts", c: "gone", name: "", n: "not-there" }]);
    expect(words(chart, null)).toEqual({});
    expect(listOn(chart, levelOf(chart, null)).rows).toMatchObject([{ label: "y.ts", where: "x" }]);
  });
});

describe("the list of a level", () => {
  const listed = (changes, focus) => {
    const chart = chartWith(changes);
    return listOn(chart, levelOf(chart, focus));
  };

  test("has every kind in turn, each with its name and where it is", () => {
    const { count, words, more, rows } = listed(CHANGES, null);
    expect([count, words, more]).toEqual([6, "1 new · 1 moved · 2 changed · 2 removed", 0]);
    expect(rows.map((row) => [row.words, row.label, row.where])).toEqual([
      ["new", "Ports", "Server › Requests"],
      ["moved", "Spring tide warning", "Jobs"],
      ["changed", "Tide times", "Server › Requests"],
      ["changed", "Server start", "Server"],
      ["removed", "Old fetch", "Jobs"],
      ["removed", "Seed", "scripts"],
    ]);
    expect(rows[1].tip).toBe("jobs/mail.py → jobs/notify.py");
  });

  test("has only what is under the level, and says where from there", () => {
    expect(listed(CHANGES, "api").rows.map((row) => [row.label, row.where])).toEqual([["Ports", "Requests"], ["Tide times", "Requests"], ["Server start", "api/src"]]);
    expect(listed(CHANGES, "jobs").rows.map((row) => row.label)).toEqual(["Spring tide warning", "Old fetch"]);
    expect(listed(CHANGES, "site").count).toBe(0);
  });

  test("stops at twenty, and says how many more there are", () => {
    const many = Array.from({ length: 1300 }, (_, index) => ({ p: `jobs/${index}.py`, c: "gone", name: `Job ${index}`, n: "jobs" }));
    const { count, more, rows } = listed(many, null);
    expect([count, more, rows.length]).toEqual([1300, 1280, 20]);
    expect(wordsIn(changesSection(theme, { ...listed(many, null), isOn: true }).at(-1))).toEqual(["and 1,280 more"]);
    const both = listed(many.slice(0, 30).map((one, index) => (index < 15 ? { ...one, c: "new" } : one)), null);
    expect([both.more, both.rows.filter((row) => row.words === "new").length, both.rows.length]).toEqual([10, 15, 20]);
  });
});

describe("turning it off and on", () => {
  let panel;
  let kept;
  let did;
  const cx = { notify: () => did.push("notify") };
  const level = () => levelOf(panel.chart, panel.focus);
  const section = () => changesSection(theme, panel.changesAsk(level()));
  const inSection = (id) => section().map((one) => withId(one, id)).find(Boolean);

  beforeEach(() => {
    resetHerdr();
    kept = new Map();
    did = [];
    Object.assign(herdr, { shared: (key) => kept.get(key), setShared: (key, value) => void kept.set(key, value) });
    panel = Object.assign(new Changes(), {
      chart: chartWith(CHANGES), focus: null, impact: null,
      liveImpact: () => panel.impact, hideImpact: () => void ((panel.impact = null), did.push("hide impact")),
      light: () => did.push("light"), explainSoon: () => did.push("explain"), pickKeepingImpact: (ref) => did.push(`pick ${ref}`),
      showLevel: (focus, ref, cx, after) => (did.push(`go to ${focus} ${ref}`), after(cx)),
    });
  });
  afterAll(resetHerdr);

  test("takes the words off the cards and folds the list to one line, and remembers it", () => {
    expect(panel.changesOn(level()).size).toBe(2);
    expect(section().length).toBe(7);
    panel.toggleChanges(cx);
    expect(panel.changesOn(level())).toBeNull();
    expect(section().map(wordsIn)).toEqual([["6 changes since the last drawing", "Show"]]);
    expect([...kept]).toEqual([["chartroom.changesHidden", true]]);
    click(inSection("changes-on"), "changes-on", cx);
    expect(panel.changesOn(level()).size).toBe(2);
    expect([...kept]).toEqual([["chartroom.changesHidden", false]]);
    click(inSection("changes-off"), "changes-off", cx);
    expect(panel.areChangesOn()).toBe(false);
    expect(did).toEqual(["notify", "notify", "notify"]);
  });

  test("makes room for an impact, and comes back in its place", () => {
    panel.impact = { source: "n:api" };
    expect([panel.areChangesOn(), panel.changesOn(level())]).toEqual([false, null]);
    panel.toggleChanges(cx);
    expect([panel.areChangesOn(), panel.impact]).toEqual([true, null]);
    expect(did).toContain("hide impact");
    panel.impact = { source: "n:api" };
    kept.set("chartroom.changesHidden", true);
    panel.toggleChanges(cx);
    expect(panel.areChangesOn()).toBe(true);
  });

  test("shows nothing where nothing changed", () => {
    panel.focus = "site";
    expect(section()).toEqual([]);
    panel.chart = readChart(JSON.stringify(raw));
    panel.focus = null;
    expect([panel.changesOn(level()), section()]).toEqual([null, []]);
  });

  test("a row goes to its card, one on this level picks it, and a removed file goes nowhere", () => {
    click(inSection("change-api/src/routes/ports.ts"), "change-api/src/routes/ports.ts", cx);
    expect(did).toEqual(["go to api.routes f:api/src/routes/ports.ts", "light", "explain"]);
    did = [];
    panel.focus = "api";
    click(inSection("change-api/src/index.ts"), "change-api/src/index.ts", cx);
    expect(did).toEqual(["pick f:api/src/index.ts"]);
    panel.focus = null;
    const gone = inSection("change-jobs/old.py");
    expect([called(gone, "on_click"), called(gone, "cursor_pointer"), called(gone, "tooltip")]).toEqual([[], [], [["jobs/old.py"]]]);
  });

  test("the button says how many there are, in green while they show, and only the count where it is narrow", () => {
    const draw = (more) => changesButton(theme, { count: 6, isOn: true, width: 900, onToggle: (cx) => panel.toggleChanges(cx), ...more });
    const colorsOf = (root) => allIn(root).flatMap((one) => [...called(one, "text_color"), ...called(one, "bg")]).flat();
    expect([wordsIn(draw()), wordsIn(draw({ width: 300 })), wordsIn(draw({ count: 1 }))]).toEqual([["6 changes"], ["6"], ["1 change"]]);
    expect(colorsOf(draw())).toContain("#done");
    expect(colorsOf(draw({ isOn: false }))).not.toContain("#done");
    expect([called(draw(), "tooltip")[0][0], called(draw({ isOn: false }), "tooltip")[0][0]]).toEqual(["Hide what is new since the last drawing (w)", "Show what is new since the last drawing (w)"]);
    click(draw(), "changes", cx);
    expect(panel.areChangesOn()).toBe(false);
  });
});
