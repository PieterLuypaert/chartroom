import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { allIn, called, click, element, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { Asking } = await import("../mods/chartroom/asking.js");
const { DetailsView } = await import("../mods/chartroom/details-view.js");
const { HeaderView } = await import("../mods/chartroom/header-view.js");
const { Keys } = await import("../mods/chartroom/keys.js");
const { Levels } = await import("../mods/chartroom/levels.js");
const { Changes } = await import("../mods/chartroom/changes.js");
const { Saving } = await import("../mods/chartroom/saving.js");
const { PageSaving } = await import("../mods/chartroom/page-saving.js");
const { Viewport } = await import("../mods/chartroom/viewport.js");

const text = readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8");
const theme = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent", "solid", "solid_foreground", "working", "blocked"].map((name) => [name, `#${name}`]));
const LAID = { cards: [], lines: [], width: 800, height: 400, zoom: 1 };
const WIDE = { width: 900, height: 700 };
const NARROW = { width: 899, height: 700 };

class Panel {}
for (const mixin of [Viewport, Levels, DetailsView, Asking, Changes, HeaderView, Saving, PageSaving, Keys]) {
  for (const name of Object.getOwnPropertyNames(mixin.prototype)) if (name !== "constructor") Panel.prototype[name] = mixin.prototype[name];
}

const hadWindow = globalThis.window;

let panel;
let did;
const cx = { notify() {}, spawn() {}, timer: { after() {} } };

beforeEach(() => {
  resetHerdr();
  globalThis.window = { paint_path: (_path, color) => element("path", color) };
  did = [];
  panel = Object.assign(new Panel(), {
    chart: readChart(text), kind: "chartroom", folder: "/tide", place: { cwd: "/tide", on: null }, size: WIDE, detailsDragged: { width: null, height: null },
    pan: { x: 0, y: 0 }, moveCount: 0, asks: [], selected: null, memo: { laid: LAID }, isSearching: false, isPicking: false, found: [], foundCursor: 0,
    searchField: { value: () => "" }, question: { value: () => "" }, handle: { focus: () => did.push("focus") },
    goTo: (part) => did.push(["goTo", part]), up: () => did.push("up"), togglePicker: () => did.push("projects"), picker: () => element("projects"),
    canvas: () => element("canvas"), heading: () => element("heading"), statusNote: "", editorPlace: () => null, impactAsk: () => null, liveImpact: () => null,
  });
});
afterAll(() => {
  resetHerdr();
  if (hadWindow === undefined) delete globalThis.window;
  else globalThis.window = hadWindow;
});

const viewOf = (focus, laid = LAID) => ({ level: levelOf(panel.chart, focus), laid });
const rows = (focus) => panel.headerRows(theme, viewOf(focus));
const chart = (focus = null, laid = LAID) => withId(panel.chartBody(theme, viewOf(focus, laid)), "chart");
const ids = (root) => allIn(root).flatMap((one) => called(one, "id").map(([id]) => id));
const popup = (root) => allIn(root).find((one) => one.kind === "Popup" && one.made[0] === "search");

describe("the header of a wide view", () => {
  test("holds the path, the search and the details toggle in one row", () => {
    const all = rows("api.routes");
    expect(all.length).toBe(1);
    expect(ids(all[0])).toEqual(["home-button", "up", "path", "trail-1", "trail-2", "redraw", "details-toggle", "full-size", "hide"]);
    expect(wordsIn(withId(all[0], "path"))).toEqual(["Server", "Requests"]);
    expect(allIn(all[0]).filter((one) => one.kind === "Popup").map((one) => one.made[0])).toEqual(["project-list", "search", "draw-ways-list"]);
  });

  test("goes up, to a level on the path, or to the top by the project's name", () => {
    const [header] = rows("api.routes");
    const project = allIn(header).find((one) => one.made[0] === "project-list").made[1];
    click(header, "up", cx);
    click(header, "trail-1", cx);
    click(project, "trail-0", cx);
    click(project, "project", cx);
    expect(did).toEqual(["up", ["goTo", "api"], ["goTo", null], "projects"]);
    expect(wordsIn(withId(project, "trail-0"))).toEqual(["Tide Tables"]);
    expect(called(withId(header, "trail-2"), "on_click")).toEqual([]);
  });

  test("has no path at the top level, where the whole project button opens the projects", () => {
    const [header, ...more] = rows(null);
    const project = allIn(header).find((one) => one.made[0] === "project-list").made[1];
    expect(more).toEqual([]);
    expect(ids(header)).toEqual(["home-button", "redraw", "details-toggle", "full-size", "hide"]);
    expect(ids(project)).toEqual(["project"]);
    expect(wordsIn(project)).toEqual(["Tide Tables"]);
    click(project, "project", cx);
    expect(did).toEqual(["projects"]);
  });

  test("has one arrow back: to home at the top, a level up inside, and only the arrow when it is short", () => {
    const button = (focus) => withId(rows(focus)[0], "home-button");
    const arrows = (focus) => allIn(button(focus)).filter((one) => one.kind === "svg").length;
    expect([arrows(null), arrows("api.routes"), wordsIn(button("api.routes"))]).toEqual([1, 0, ["Chartroom"]]);
    panel.size = { width: 419, height: 700 };
    expect([arrows("api.routes"), wordsIn(button("api.routes"))]).toEqual([1, []]);
  });

  test("gives way in the search first, but not while you type in it", () => {
    const shrinks = () => called(popup(rows("api.routes")[0]), "flex_shrink");
    expect(shrinks()).toEqual([[8]]);
    panel.isSearching = true;
    expect(shrinks()).toEqual([[0]]);
    expect(called(popup(rows("api.routes")[0]), "anchor")).toEqual([["top_right"]]);
  });

  test("keeps the name of the level you are on whole when the path is too long, unless the search is open", () => {
    const shrinks = () => ["trail-1", "trail-2"].map((id) => called(withId(rows("api.routes")[0], id), "flex_shrink")[0][0]);
    const [earlier, here] = shrinks();
    expect(earlier).toBeGreaterThan(0);
    expect(here).toBe(0);
    expect(called(withId(rows("api.routes")[0], "trail-1"), "tooltip")).toEqual([["Server"]]);
    panel.isSearching = true;
    expect(shrinks()[1]).toBeGreaterThan(0);
    expect(shrinks()[0]).toBeGreaterThan(100 * shrinks()[1]);
  });

  test("has no search, path or details toggle without a chart on screen", () => {
    const [header, ...more] = panel.headerRows(theme, null);
    expect(more).toEqual([]);
    expect(popup(header)).toBeUndefined();
    expect(ids(header)).not.toContain("details-toggle");
  });
});

describe("the header of a narrow view", () => {
  beforeEach(() => {
    panel.size = NARROW;
  });

  test("keeps the path and the details toggle in a row of their own", () => {
    const [header, trail, ...more] = rows("api.routes");
    expect(more).toEqual([]);
    expect(ids(header)).toEqual(["home-button", "redraw", "full-size", "hide"]);
    expect(ids(trail)).toEqual(["up", "trail-0", "trail-1", "trail-2", "details-toggle"]);
    expect(wordsIn(trail)).toEqual(["Tide Tables", "Server", "Requests"]);
    click(trail, "trail-0", cx);
    expect(did).toEqual([["goTo", null]]);
  });

  test("lets the search give way while you type too, with its list on the left", () => {
    panel.isSearching = true;
    const search = popup(rows(null)[0]);
    expect(called(search, "flex_shrink")).toEqual([[8]]);
    expect(called(search, "anchor")).toEqual([["top_left"]]);
  });
});

describe("the line above a level's name", () => {
  const lineOf = (focus) => wordsIn(DetailsView.prototype.heading.call(panel, theme, levelOf(panel.chart, focus)))[0];

  test("calls a part what its card calls it", () => {
    const words = { ui: "app", service: "server", worker: "background jobs", feature: "feature", library: "shared code", data: "data", config: "setup", test: "tests", external: "outside service", misc: "other" };
    for (const [kind, word] of Object.entries(words)) {
      panel.chart.nodes.get("api").kind = kind;
      expect(lineOf("api")).toMatch(new RegExp(`^${word} · \\d+ cards$`));
    }
    expect(lineOf(null)).toMatch(/^the whole app · \d+ cards$/);
  });

  test("counts a single card as one", () => {
    const level = { ...levelOf(panel.chart, "api"), outside: [] };
    expect(wordsIn(DetailsView.prototype.heading.call(panel, theme, { ...level, inside: level.inside.slice(0, 1) }))[0]).toBe("server · 1 card");
  });
});

describe("the zoom buttons", () => {
  test("stand on the chart in both views, once it is laid out", () => {
    for (const size of [WIDE, NARROW]) {
      panel.size = size;
      expect(withId(chart(), "zoom")).toBeDefined();
      expect(rows("api").flatMap(ids)).not.toContain("zoom");
    }
    expect(withId(chart(null, null), "zoom")).toBeUndefined();
  });

  test("have the ? across from them, and a note above both", () => {
    panel.statusNote = "Pick a card first";
    for (const size of [WIDE, NARROW]) {
      panel.size = size;
      expect(allIn(chart()).filter((one) => one.kind === "Popup").map((one) => one.made[0])).toEqual(["save-ways-list", "keys-list"]);
      expect(wordsIn(withId(chart(), "note"))).toEqual(["Pick a card first"]);
    }
  });

  test("have the one for what is new beside them, only on a chart that has any", () => {
    const changed = () => [chart(), panel.chartBody(theme, viewOf(null))].map((root) => ids(root).filter((id) => id.startsWith("change")));
    expect(changed()).toEqual([[], []]);
    panel.chart = readChart(JSON.stringify({ ...JSON.parse(text), changes: [{ p: "api/src/index.ts", c: "changed" }] }));
    for (const size of [WIDE, NARROW]) {
      panel.size = size;
      expect(ids(withId(chart(), "zoom"))).toEqual(["zoom", "zoom-out", "zoom-fit", "zoom-in", "changes", "save-picture"]);
      expect(changed()).toEqual([["changes"], ["changes", "changes-off", "change-api/src/index.ts"]]);
    }
    const tip = () => called(withId(chart(), "changes"), "tooltip")[0][0];
    expect(tip()).toStartWith("Hide what is new");
    herdr.shared = (key) => key === "chartroom.changesHidden";
    expect(tip()).toStartWith("Show what is new");
    panel.selected = "n:api";
    expect(changed()).toEqual([["changes"], ["changes"]]);
  });

  test("zoom in, out and back to the width", () => {
    for (const [id, zoom] of [["zoom-in", 1.2], ["zoom-out", 1 / 1.2], ["zoom-fit", null]]) {
      click(chart(), id, cx);
      expect(panel.zoom).toBe(zoom);
    }
  });

  test("keep the press from the chart, so the card stays picked, and give the panel its keys", () => {
    const [[button, press]] = called(withId(chart(), "zoom"), "on_mouse_down");
    press({}, { stop_propagation: () => did.push("stopped") });
    expect(button).toBe("left");
    expect(did).toEqual(["focus", "stopped"]);
  });

  test("have the one that saves a picture beside them, dimmed while there is none to save", () => {
    panel.savePicture = () => did.push("saved");
    const laid = { ...LAID, cards: [{ id: "n:api" }] };
    const colorOf = (root) => allIn(withId(root, "save-picture")).find((one) => one.kind === "path").made[0];
    expect(ids(withId(chart(null, laid), "zoom"))).toEqual(["zoom", "zoom-out", "zoom-fit", "zoom-in", "save-picture"]);
    click(chart(null, laid), "save-picture", cx);
    expect(did).toEqual(["saved"]);
    expect([colorOf(chart(null, laid)), colorOf(chart())]).toEqual([theme.muted, theme.dim]);
    panel.isSavingPicture = true;
    expect(colorOf(chart(null, laid))).toBe(theme.dim);
  });
});
