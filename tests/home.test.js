import { afterAll, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { allIn, called, click, element, nested, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { CHANGED, FIND_ASKS, FIND_EDITOR, FIND_EXPLAIN, FIND_HOME, FIND_MAP, START_ASK, START_DRAW, STOP_ASK, STOP_DRAW, COUNT_FILES, SAME_ROOT } = await import("../mods/chartroom/find.js");
const { agoWords, atOf, homeOf, homeSources, movedAt, rowOf, shortened, withOpened } = await import("../mods/chartroom/home-model.js");
const { levelOf } = await import("../mods/chartroom/level-model.js");
const { default: Chartroom } = await import("../mods/chartroom/main.js");

const chartFile = JSON.parse(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const COLORS = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent", "solid", "solid_foreground", "working", "blocked", "done"].map((name) => [name, `#${name}`]));
const NOW = Date.parse("2026-12-23T12:00:00");
const before = (hours) => new Date(NOW - hours * 3600000).toISOString();
const { localStorage: hadStorage, window: hadWindow } = globalThis;
const chartOf = (name, hours) => JSON.stringify({ ...chartFile, meta: { ...chartFile.meta, generatedAt: before(hours), repos: [] }, project: { name, summary: `What ${name} does.` } });

let disk;
let memory;
let layoutNow;
let ran;
let later;
let ticks;
let started;
let focused;
let withKeys;
let open;

const nearest = (folder) => Object.keys(disk).filter((root) => (folder === root || folder.startsWith(`${root}/`)) && (disk[root].chart || disk[root].progress)).sort((a, b) => b.length - a.length)[0];
const cx = {
  notify() {}, bind_keys() {}, stop_propagation() {},
  focus_handle: () => {
    const handle = { focus: () => { focused += 1; withKeys = handle; }, is_focused: () => withKeys === handle };
    return handle;
  },
  new: nested,
  spawn: (work) => void work(cx),
  timer: { every: (ms, work) => ticks.push([ms, work]), after: (_ms, work) => later.push(work) },
};
const settle = async () => {
  for (let turn = 0; turn < 12; turn += 1) {
    later.splice(0).forEach((work) => work(cx));
    await Bun.sleep(0);
  }
};

beforeEach(() => {
  resetHerdr();
  setSystemTime(NOW);
  disk = {
    "/code/tide": { chart: chartOf("Tide tables", 2) },
    "/code/ferry": { chart: chartOf("Ferry planner", 30) },
    "/code/lighthouse": { chart: chartOf("Lighthouse", 80) },
    "/code/harbour": {},
  };
  memory = new Map();
  Object.assign(globalThis, { localStorage: fakeStorage(), window: { paint_path: () => element("path") } });
  [ran, later, ticks, started] = [[], [], [], []];
  focused = 0;
  withKeys = null;
  layoutNow = { id: "root", children: [{ id: "chartroom", hidden: false }] };
  const space = (id, name, folder, isActive = false, machine = null) => ({ id, name, folder, machine, active: isActive, tabs: [{ id: `${id}-terminal`, active: true }] });
  const list = [space("s1", "tide", "/code/tide", true), space("s2", "ferry", "/code/ferry"), space("s3", "harbour", "/code/harbour")];
  Object.assign(herdr, {
    spaces: () => list, layout: () => layoutNow, theme: () => COLORS, home: () => "/home/me",
    shared: (key) => (memory.has(key) ? JSON.parse(memory.get(key)) : undefined), setShared: (key, value) => void memory.set(key, JSON.stringify(value)),
    run: (name, args) => void ran.push([name, args]),
    exec: async (_command, [, script, , ...args], { on } = {}) => {
      if (on === "gone") throw new Error("no route to host");
      if (script === FIND_HOME) return { code: 0, stderr: "", stdout: args.map((folder) => {
        const root = nearest(folder);
        const one = disk[root] ?? {};
        return [folder, root ?? "", one.isDrawing ? "running" : "idle", one.progress ? JSON.stringify(one.progress) : "", (one.chart ?? "").slice(0, 8000), ""].join("\n").slice(0, -1);
      }).join("\n") + "\n" };
      if (script === FIND_MAP) {
        const root = nearest(args[0]);
        if (!root) return { code: 3, stdout: "", stderr: "" };
        const { chart, progress, isDrawing, isBroken } = disk[root];
        if (isBroken) return { code: 1, stdout: "", stderr: "permission denied" };
        return { code: 0, stderr: "", stdout: [root, isDrawing ? "running" : "idle", progress ? JSON.stringify(progress) : "", "", chart ? `chartroom ${chart.length}:1` : "none", chart ?? ""].join("\n") };
      }
      if (script === START_DRAW) {
        started.push(args[0]);
        return { code: 0, stdout: "started\n", stderr: "" };
      }
      if (script.startsWith('cd "$1" && pwd')) return { code: 0, stdout: "/repo/mods/chartroom\n", stderr: "" };
      if (script === COUNT_FILES) return { code: 0, stdout: "12\n", stderr: "" };
      return { code: 1, stdout: "", stderr: "" };
    },
  });
  open = (props = {}) => {
    herdr.props = () => props;
    const panel = new Chartroom();
    panel.init(props, cx);
    panel.resized({ width: 1100, height: 760 }, cx);
    return panel;
  };
});
afterAll(() => {
  resetHerdr();
  setSystemTime();
  for (const [name, had] of Object.entries({ localStorage: hadStorage, window: hadWindow })) {
    if (had === undefined) delete globalThis[name];
    else globalThis[name] = had;
  }
});

function fakeStorage() {
  const kept = new Map();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) };
}

const words = (panel) => wordsIn(panel.render(cx));
const press = (panel, key) => panel.onKey({ key, modifiers: {} }, cx);
const pathTo = (one, handle) => {
  if (typeof one === "string") return [];
  if (called(one, "track_focus").some(([tracked]) => tracked === handle)) return [one];
  const path = one.kids.map((kid) => pathTo(kid, handle)).find((found) => found.length);
  return path ? [...path, one] : [];
};
const type = (panel, key) => {
  let isStopped = false;
  const stopping = { ...cx, stop_propagation: () => (isStopped = true) };
  for (const one of pathTo(panel.render(cx), withKeys)) {
    if (!isStopped) for (const [hear] of called(one, "on_key_down")) hear({ key, modifiers: {} }, stopping);
  }
};
const cards = (panel) => allIn(panel.render(cx)).filter((one) => called(one, "id")[0]?.[0]?.startsWith("home-") && called(one, "border_1").length && called(one, "tooltip")[0][0] !== "Your Claude starts drawing").map((one) => wordsIn(one)[0]);
const picked = (panel) => {
  const now = panel.homeNow();
  return [...now.charts, ...now.others].find((one) => one.id === atOf(now, panel.homeAt))?.label ?? "Choose";
};
const openCard = async (panel, folder) => {
  click(panel.render(cx), `home-:${folder}`, cx);
  await settle();
};
const ready = async (props) => {
  const panel = open(props);
  panel.render(cx);
  await settle();
  return panel;
};
const inColumn = ({ levels }) => ({ layouts: Object.fromEntries(levels.map(({ key, cards }) => [key, { width: 300, height: 90 * cards.length, cards: Object.fromEntries(cards.map(({ id }, index) => [id, [0, 90 * index]])), lines: {} }])) });
const laidOut = async () => {
  const { exec } = herdr;
  let tell;
  Object.assign(herdr, {
    exec: async (command, args, options) => (command === "bun" ? { code: 0, stdout: JSON.stringify(inColumn(JSON.parse(args[1]))), stderr: "" } : exec(command, args, options)),
    nextCommand: () => new Promise((resolve) => (tell = resolve)),
  });
  const panel = await ready();
  await openCard(panel, "/code/tide");
  panel.render(cx);
  await settle();
  expect(withId(panel.render(cx), "save-picture")).toBeDefined();
  const hear = async (command) => {
    tell(command);
    await settle();
  };
  return { panel, hear };
};
const jumpToPort = async (panel) => {
  panel.render(cx);
  panel.selected = "n:api";
  panel.jumpTo({ focus: "site.pages", ref: "f:site/src/pages/port.tsx" }, cx);
  await settle();
  expect([panel.focus, panel.canTravel(-1)]).toEqual(["site.pages", true]);
};
const TAB = { tab: true, space: "s1", project: { folder: "/code/tide", on: null, label: "tide" } };

describe("opening the Chartroom", () => {
  for (const [name, props] of [["the side panel", {}], ["a tab of its own", TAB]]) {
    test(`shows home in ${name}: the charts, newest first, and the projects without one`, async () => {
      const panel = await ready(props);
      expect(panel.isHome).toBe(true);
      expect(cards(panel)).toEqual(["Tide tables", "Ferry planner"]);
      expect(words(panel)).toEqual(expect.arrayContaining(["Your charts", "What Tide tables does.", "drawn 2 h ago", "drawn yesterday", "This space", "No chart yet", "harbour", "Draw", "Choose a folder…"]));
      expect(words(panel)).not.toContain("Update");
    });
  }

  test("has a header at home only in the side panel, where it holds the close button", async () => {
    const panel = await ready();
    expect(words(panel)[0]).toBe("Chartroom");
    expect(withId(panel.render(cx), "hide")).toBeDefined();
    const tab = await ready(TAB);
    expect(words(tab)[0]).toBe("Your charts");
    await openCard(tab, "/code/tide");
    expect(wordsIn(withId(tab.render(cx), "home-button"))).toEqual(["Chartroom"]);
  });

  test("comes back to home each time the side panel is shown again", async () => {
    const panel = await ready();
    press(panel, "enter");
    await settle();
    expect([panel.isHome, words(panel).includes("Update")]).toEqual([false, true]);
    layoutNow.children[0].hidden = true;
    panel.render(cx);
    expect(panel.isHome).toBe(false);
    layoutNow.children[0].hidden = false;
    expect(words(panel)).toContain("Your charts");
    await settle();
    expect(panel.isHome).toBe(true);
  });

  const buttonOf = (tab) => {
    const button = new Chartroom();
    herdr.props = () => ({ button: true });
    button.init({}, cx);
    herdr.panes = () => (tab ? [{ mod: "chartroom", tab }] : []);
    return button;
  };

  test("the button opens a tab that starts at home, and brings one that is open back to home", async () => {
    const button = buttonOf(null);
    button.toggleFullSize();
    const [, made] = ran.find(([name]) => name === "tab.new");
    const panel = await ready(made.props);
    expect(panel.isHome).toBe(true);
    await openCard(panel, "/code/tide");
    expect([panel.isHome, words(panel).includes("Update")]).toEqual([false, true]);
    herdr.spaces()[0].tabs.push({ id: "ours", active: false });
    buttonOf("ours").toggleFullSize();
    expect(ran.at(-1)).toEqual(["tab.select", { id: "ours" }]);
    herdr.props = () => made.props;
    expect(words(panel)).toContain("Your charts");
  });

  test("a tab stays as it was when another space's tab is opened, or when it is only drawn again", async () => {
    const panel = await ready(TAB);
    await openCard(panel, "/code/tide");
    memory.set("chartroom.opened", JSON.stringify({ at: NOW + 5, space: "s2", folder: "/code/ferry", on: null, project: null }));
    panel.render(cx);
    await settle();
    panel.render(cx);
    expect(panel.isHome).toBe(false);
  });

  test("a tab made before the button named its space is known by its folder", async () => {
    const panel = await ready({ tab: true, project: TAB.project });
    await openCard(panel, "/code/tide");
    memory.set("chartroom.opened", JSON.stringify({ at: NOW + 5, space: "s1", folder: "/code/tide", on: null, project: null }));
    expect(words(panel)).toContain("Your charts");
  });

  test("a tab without a project, whose space is closed, is not told anything", async () => {
    const panel = await ready({ tab: true, space: "closed", project: null });
    press(panel, "enter");
    await settle();
    memory.set("chartroom.opened", JSON.stringify({ at: NOW + 5, space: "s1", on: null, project: null }));
    panel.render(cx);
    expect(panel.isHome).toBe(false);
  });

  test("a tab on its chart does not go home for a click from before it was made", async () => {
    memory.set("chartroom.opened", JSON.stringify({ at: NOW - 5, space: "s1", folder: "/code/tide", on: null, project: null }));
    expect((await ready({ ...TAB, isDirect: true })).isHome).toBe(false);
  });

  test("full size from the side panel goes straight to the chart, also in a tab that is at home", async () => {
    const panel = await ready();
    await openCard(panel, "/code/ferry");
    press(panel, "f");
    const [, made] = ran.find(([name]) => name === "tab.new");
    const direct = await ready(made.props);
    expect([direct.isHome, direct.chart.name]).toEqual([false, "Ferry planner"]);

    const tab = await ready(TAB);
    herdr.props = () => ({});
    herdr.spaces()[0].tabs.push({ id: "ours", active: false });
    herdr.panes = () => [{ mod: "chartroom", tab: "ours" }];
    setSystemTime(NOW + 1000);
    press(panel, "f");
    expect(ran.at(-1)).toEqual(["tab.select", { id: "ours" }]);
    herdr.props = () => TAB;
    tab.render(cx);
    await settle();
    expect([tab.isHome, tab.chart.name]).toEqual([false, "Ferry planner"]);
  });
});

describe("home and the chart under it", () => {
  test("h and Chartroom in the header go home, and enter goes back to the exact spot", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    const goHome = [() => press(panel, "h"), () => click(panel.render(cx), "home-button", cx)];
    for (const go of goHome) {
      Object.assign(panel, { focus: "api", selected: "f:api/src/server.ts", zoom: 1.4, pan: { x: -30, y: 40 } });
      go();
      expect(words(panel)).toContain("Your charts");
      expect(picked(panel)).toBe("Tide tables");
      press(panel, "enter");
      expect(panel.isHome).toBe(false);
      await settle();
      expect(panel).toMatchObject({ isHome: false, focus: "api", selected: "f:api/src/server.ts", zoom: 1.4, pan: { x: -30, y: 40 } });
    }
  });

  test("a chart left for another one is where it was, too", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    Object.assign(panel, { focus: "api", zoom: 1.4 });
    press(panel, "h");
    await openCard(panel, "/code/ferry");
    expect(panel.chart.name).toBe("Ferry planner");
    press(panel, "h");
    expect(picked(panel)).toBe("Ferry planner");
    await openCard(panel, "/code/tide");
    expect(panel).toMatchObject({ focus: "api", zoom: 1.4 });
    expect(panel.chart.name).toBe("Tide tables");
  });

  test("a tab made on a folder inside the project is where it was, too", async () => {
    const panel = await ready({ ...TAB, isDirect: true, project: { folder: "/code/tide/api", on: null, label: "api" } });
    Object.assign(panel, { focus: "api", zoom: 1.4 });
    press(panel, "h");
    await openCard(panel, "/code/tide");
    expect(panel).toMatchObject({ isHome: false, focus: "api", zoom: 1.4 });
  });

  test("a tab that followed the focused space keeps the last spot, not the one from before it followed", async () => {
    const panel = await ready({ ...TAB, isDirect: true });
    Object.assign(panel, { focus: "api", zoom: 1.4 });
    panel.pin(null, cx);
    await settle();
    Object.assign(panel, { focus: "web", zoom: 2 });
    press(panel, "h");
    press(panel, "enter");
    await settle();
    expect(panel).toMatchObject({ isHome: false, focus: "web", zoom: 2, pinned: { folder: "/code/tide" } });
  });

  test("enter goes back to the chart opened last, also after the focus moved to another space", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    Object.assign(panel, { focus: "api", zoom: 1.4 });
    press(panel, "h");
    for (const space of herdr.spaces()) space.active = space.id === "s2";
    panel.render(cx);
    await settle();
    expect([panel.isHome, panel.chart.name, picked(panel)]).toEqual([true, "Ferry planner", "Tide tables"]);
    press(panel, "enter");
    await settle();
    expect([panel.isHome, panel.chart.name, panel.focus, panel.zoom]).toEqual([false, "Tide tables", "api", 1.4]);
  });

  test("a chart says what is new until w turns it off, also after the next update and in a tab of its own", async () => {
    const news = async (panel) => {
      for (let turn = 0; turn < 3; turn += 1) {
        panel.render(cx);
        await settle();
      }
      return words(panel).filter((one) => /^(\d+ (new|changed)|What is new|\d+ changes?( since.*)?)$/.test(one)).sort();
    };
    const drawnWith = (changes, hours) => JSON.stringify({ ...JSON.parse(chartOf("Tide tables", hours)), changes });
    disk["/code/tide"].chart = drawnWith([{ p: "api/src/index.ts", c: "changed" }], 2);
    const panel = await ready();
    await openCard(panel, "/code/tide");
    expect(await news(panel)).toEqual(["1 changed", "1 changed", "What is new"]);
    press(panel, "w");
    expect(await news(panel)).toEqual(["1 change since the last drawing"]);
    disk["/code/tide"].chart = drawnWith([{ p: "api/src/index.ts", c: "new" }, { p: "jobs/fetch.py", c: "new" }], 1);
    panel.refresh(cx);
    expect(await news(panel)).toEqual(["2 changes since the last drawing"]);
    const other = await ready(TAB);
    globalThis.localStorage = fakeStorage();
    await openCard(other, "/code/tide");
    expect(await news(other)).toEqual(["2 changes since the last drawing"]);
    press(other, "w");
    expect(await news(other)).toEqual(["1 new", "1 new", "2 new", "What is new"]);
  });

  test("b goes back over the steps of the chart in view: another project starts with none, and each keeps its own", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    await jumpToPort(panel);
    press(panel, "h");
    press(panel, "b");
    expect(panel.focus).toBe("site.pages");
    await openCard(panel, "/code/ferry");
    expect([panel.chart.name, panel.canTravel(-1), panel.canTravel(1)]).toEqual(["Ferry planner", false, false]);
    press(panel, "b");
    expect([panel.chart.name, panel.focus]).toEqual(["Ferry planner", null]);
    press(panel, "h");
    await openCard(panel, "/code/tide");
    press(panel, "b");
    await settle();
    expect([panel.chart.name, panel.focus, panel.selected]).toEqual(["Tide tables", null, "n:api"]);
    expect(panel.canTravel(1)).toBe(true);
  });

  test("a space without a chart, and the one after it, start with no steps", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    await jumpToPort(panel);
    for (const folder of ["/code/harbour", "/code/lighthouse"]) {
      panel.pin({ folder, on: null, label: folder }, cx);
      await settle();
      expect([folder, panel.canTravel(-1)]).toEqual([folder, false]);
    }
  });

  test("the same folder on another machine starts with no steps, and each keeps its own", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    const at = (on) => ({ folder: "/code/tide", on, label: "tide" });
    panel.pin(at(null), cx);
    await settle();
    await jumpToPort(panel);
    panel.pin(at("laptop"), cx);
    panel.render(cx);
    await settle();
    panel.render(cx);
    expect([panel.place.on, panel.chart.name, panel.canTravel(-1)]).toEqual(["laptop", "Tide tables", false]);
    panel.showLevel(null, null, cx);
    await jumpToPort(panel);
    panel.refresh(cx);
    await settle();
    expect(panel.canTravel(-1)).toBe(true);
    panel.pin(at(null), cx);
    await settle();
    expect([panel.place.on, panel.canTravel(-1)]).toEqual([null, true]);
    panel.refresh(cx);
    await settle();
    expect(panel.canTravel(-1)).toBe(true);
  });

  test("the same folder on another machine opens on its top level with nothing picked, and the first one keeps its place", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    const at = (on) => ({ folder: "/code/tide", on, label: "tide" });
    const place = () => [panel.place.on, panel.chart.name, panel.focus, panel.selected];
    panel.pin(at(null), cx);
    await settle();
    await jumpToPort(panel);
    panel.pin(at("laptop"), cx);
    await settle();
    expect(place()).toEqual(["laptop", "Tide tables", null, null]);
    panel.showLevel("api", null, cx);
    panel.refresh(cx);
    await settle();
    expect(place()).toEqual(["laptop", "Tide tables", "api", null]);
    panel.pin(at(null), cx);
    await settle();
    expect(place()).toEqual([null, "Tide tables", "site.pages", "f:site/src/pages/port.tsx"]);
  });

  for (const [name, from, to] of [
    ["on another machine", ["/code/tide", null], ["/code/tide", "laptop"]],
    ["back on this computer", ["/code/tide", "laptop"], ["/code/tide", null]],
    ["in another folder", ["/code/tide", null], ["/code/lighthouse", null]],
  ]) {
    test(`says it is looking for a chart, not that there is none, while the one ${name} is read`, async () => {
      const panel = await ready();
      await openCard(panel, "/code/ferry");
      const pin = ([folder, on]) => panel.pin({ folder, on, label: "x" }, cx);
      pin(from);
      await settle();
      expect(panel.chart.name).toBe("Tide tables");
      const seen = new Set();
      pin(to);
      for (let turn = 0; turn < 12; turn += 1) {
        await Bun.sleep(0);
        words(panel).filter((one) => /^(No chart of|Looking for a chart|Draw the chart)/.test(one)).forEach((one) => seen.add(one));
        later.shift()?.(cx);
      }
      expect([...seen]).toEqual(["Looking for a chart…"]);
      expect([panel.chart.name, panel.isChecked]).toEqual([to[0] === "/code/lighthouse" ? "Lighthouse" : "Tide tables", true]);
    });
  }

  test("a tab opened on a card of a project on another machine shows that card", async () => {
    const panel = await ready({ ...TAB, project: { ...TAB.project, on: "laptop" }, focus: "site.pages", selected: "f:site/src/pages/port.tsx" });
    expect([panel.place.on, panel.chart.name, panel.focus, panel.selected]).toEqual(["laptop", "Tide tables", "site.pages", "f:site/src/pages/port.tsx"]);
  });

  test("b skips a card that went with an update", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    await jumpToPort(panel);
    panel.jumpTo({ focus: "api.routes", ref: "f:api/src/routes/tides.ts" }, cx);
    await settle();
    const next = JSON.parse(chartOf("Tide tables", 1));
    disk["/code/tide"].chart = JSON.stringify({ ...next, files: next.files.filter((one) => one.p !== "site/src/pages/port.tsx") });
    panel.refresh(cx);
    await settle();
    expect(panel.chart.files.has("site/src/pages/port.tsx")).toBe(false);
    press(panel, "b");
    await settle();
    expect([panel.focus, panel.selected, panel.canTravel(-1)]).toEqual([null, "n:api", false]);
  });

  test("b has nowhere to go when an update took the part you were in and you came from the top, and forgets the card that went", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    panel.render(cx);
    panel.jumpTo({ focus: "site.pages", ref: "f:site/src/pages/port.tsx" }, cx);
    await settle();
    expect(panel.canTravel(-1)).toBe(true);
    const next = JSON.parse(chartOf("Tide tables", 1));
    disk["/code/tide"].chart = JSON.stringify({ ...next, nodes: next.nodes.filter((one) => one.id !== "site.pages"), files: next.files.filter((one) => one.n !== "site.pages") });
    panel.refresh(cx);
    await settle();
    expect([panel.chart.nodes.has("site.pages"), panel.focus, panel.canTravel(-1)]).toEqual([false, null, false]);
    panel.jumpTo({ focus: "api.routes", ref: "f:api/src/routes/tides.ts" }, cx);
    await settle();
    press(panel, "b");
    await settle();
    expect([panel.focus, panel.selected]).toEqual([null, null]);
  });

  test("the keys of the chart do nothing at home, and ? lists those that do", async () => {
    const panel = await ready();
    const at = JSON.stringify([panel.detailsFolded, panel.zoom, panel.isSearching, panel.isPicking, panel.focus]);
    for (const key of ["u", "s", "d", "0", "-", "/", "p", "f", "a", "backspace", "h", "i"]) press(panel, key);
    await settle();
    expect([JSON.stringify([panel.detailsFolded, panel.zoom, panel.isSearching, panel.isPicking, panel.focus]), started, ran, panel.isHome]).toEqual([at, [], [], true]);
    press(panel, "?");
    expect(words(panel)).toEqual(expect.arrayContaining(["Pick a chart", "Open it", "Close"]));
    press(panel, "escape");
    expect(ran).toEqual([]);
    press(panel, "escape");
    expect(ran[0]).toEqual(["layout.hide", { id: "chartroom" }]);
  });

  test("esc does not close a tab of its own", async () => {
    const panel = await ready(TAB);
    press(panel, "escape");
    expect(ran).toEqual([]);
  });

  test("going home closes what was open over the chart, and takes the keyboard from the question", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    Object.assign(panel, { isPicking: true, isSearching: true, isModelOpen: true, isDrawMenuOpen: true, isSaveMenuOpen: true, isTyping: true });
    focused = 0;
    panel.goHome(cx);
    expect(panel).toMatchObject({ isPicking: false, isSearching: false, isModelOpen: false, isDrawMenuOpen: false, isSaveMenuOpen: false });
    expect(focused).toBe(1);
    press(panel, "right");
    expect(picked(panel)).toBe("Ferry planner");
  });

  test("the list of models brings the folded details back with it, so esc closes it and the panel hears keys again", async () => {
    const panel = await ready();
    await openCard(panel, "/code/ferry");
    press(panel, "d");
    expect(pathTo(panel.render(cx), panel.modelList)).toEqual([]);

    press(panel, "m");
    expect(pathTo(panel.render(cx), panel.modelList)).not.toEqual([]);
    type(panel, "escape");
    type(panel, "h");
    expect([panel.isModelOpen, panel.detailsFolded, panel.isHome]).toEqual([false, false, true]);
  });

  test("a menu left open and a question about the chart go when another project comes in view", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    panel.askPage(cx);
    panel.openSaveMenu(true, cx);
    expect([panel.isAskingPage(), panel.isSaveMenuOpen]).toEqual([true, true]);
    panel.moveTo("elsewhere", { cwd: "/code/ferry", on: null });
    expect([panel.isAskingPage(), panel.isSaveMenuOpen]).toEqual([false, false]);
  });

  for (const [name, flag, open, cursor] of [
    ["menu beside Update", "isDrawMenuOpen", (panel) => panel.openDrawMenu(true, cx), "drawMenuCursor"],
    ["save menu", "isSaveMenuOpen", (panel) => panel.openSaveMenu(true, cx), "saveMenuCursor"],
    ["model list", "isModelOpen", (panel) => panel.openModels(true, cx), "modelCursor"],
  ]) {
    test(`the ${name}, left open, closes when another project comes in view, and the keys work there`, async () => {
      const panel = await ready();
      await openCard(panel, "/code/tide");
      open(panel);
      expect([panel[flag], panel.handle.is_focused()]).toEqual([true, false]);
      panel.pin({ folder: "/code/harbour", on: null, label: "harbour" }, cx);
      await settle();
      panel.render(cx);
      expect([panel[flag], panel.handle.is_focused(), panel.kind]).toEqual([false, true, "none"]);
      press(panel, "p");
      expect(panel.isPicking).toBe(true);
    });

    const isKept = flag !== "isSaveMenuOpen";
    test(`the ${name} ${isKept ? "stays open" : "closes"} when the terminal goes to another folder of the project`, async () => {
      const panel = await ready();
      await openCard(panel, "/code/tide");
      for (const folder of ["/code/tide/src", "/code/tide/src/pages", "/code/tide", "/code/tide/src"]) {
        open(panel);
        const list = withKeys;
        panel.pin({ folder, on: null, label: "tide" }, cx);
        await settle();
        panel.render(cx);
        expect([panel.chart.name, panel[flag], withKeys === (isKept ? list : panel.handle)]).toEqual(["Tide tables", isKept, true]);
      }
    });

    for (const [where, place] of Object.entries({
      "a project inside this one": { folder: "/code/tide/vendor/ferry", on: null },
      "a folder whose name starts the same": { folder: "/code/tide-old", on: null },
      "the same folder on another machine": { folder: "/code/tide", on: "laptop" },
      "the same folder on a machine out of reach": { folder: "/code/tide", on: "gone" },
    })) {
      test(`the ${name} closes when ${where} comes in view`, async () => {
        disk["/code/tide/vendor/ferry"] = { chart: chartOf("Vendored ferry", 3) };
        const panel = await ready();
        await openCard(panel, "/code/tide");
        open(panel);
        panel.pin({ ...place, label: "x" }, cx);
        expect(panel[flag]).toBe(isKept && where === "a project inside this one");
        await settle();
        expect([panel[flag], panel.handle.is_focused()]).toEqual([false, true]);
      });
    }

    test(`the ${name} closes each time you go to a project inside this one, or back`, async () => {
      disk["/code/tide/vendor/ferry"] = { chart: chartOf("Vendored ferry", 3) };
      const panel = await ready();
      await openCard(panel, "/code/tide");
      for (const [folder, chart] of [["/code/tide/vendor/ferry", "Vendored ferry"], ["/code/tide", "Tide tables"], ["/code/tide/vendor/ferry", "Vendored ferry"], ["/code/tide", "Tide tables"]]) {
        open(panel);
        panel.pin({ folder, on: null, label: "x" }, cx);
        await settle();
        expect([panel.chart.name, panel[flag], panel.handle.is_focused()]).toEqual([chart, false, true]);
      }
    });

    for (const [what, change] of Object.entries({
      "a drawing takes its place": () => Object.assign(disk["/code/tide"], { isDrawing: true, progress: { step: "scan", isUpdate: true } }),
      "its chart is taken away": () => Object.assign(disk["/code/tide"], { chart: null, progress: { step: "failed" } }),
      "its project is gone": () => delete disk["/code/tide"],
    })) {
      for (const [how, look] of Object.entries({
        "": (panel) => panel.refresh(cx),
        " and the terminal goes to another folder": (panel) => panel.pin({ folder: "/code/tide/src", on: null, label: "tide" }, cx),
      })) {
        test(`the ${name} closes when ${what}${how}`, async () => {
          const panel = await ready();
          await openCard(panel, "/code/tide");
          open(panel);
          change();
          look(panel);
          await settle();
          panel.render(cx);
          expect([panel[flag], panel.handle.is_focused()]).toEqual([false, true]);
          press(panel, "p");
          expect(panel.isPicking).toBe(true);
        });
      }
    }

    test(`the ${name} closes without taking the keyboard from where you went on`, async () => {
      const panel = await ready();
      await openCard(panel, "/code/tide");
      open(panel);
      const terminal = {};
      withKeys = terminal;
      panel.pin({ folder: "/code/harbour", on: null, label: "harbour" }, cx);
      await settle();
      panel.render(cx);
      expect([panel[flag], withKeys === terminal]).toEqual([false, true]);
    });

    test(`the ${name} hears the keys again after the focus command, and the panel once it is closed`, async () => {
      const { panel, hear } = await laidOut();
      open(panel);
      const before = panel[cursor];
      withKeys = {};
      type(panel, "down");
      expect(panel[cursor]).toBe(before);
      await hear("focus");
      type(panel, "down");
      expect([panel[flag], panel[cursor]]).toEqual([true, before + 1]);
      type(panel, "p");
      expect([panel[flag], panel.isPicking]).toEqual([true, false]);
      type(panel, "escape");
      type(panel, "p");
      expect([panel[flag], panel.isPicking]).toEqual([false, true]);
    });

    test(`the ${name} closes when a message opens the chart it is over, and the keys work there`, async () => {
      const { panel } = await laidOut();
      open(panel);
      withKeys = {};
      panel.openGoal({ kind: "explain", folder: "/code/tide", label: "Tide tables", card: "n:api", focus: null }, cx);
      await settle();
      expect([panel.chart.name, panel.selected, panel[flag]]).toEqual(["Tide tables", "n:api", false]);
      type(panel, "p");
      expect(panel.isPicking).toBe(true);
    });
  }

  test("the focus command gives the panel the keys with no menu open", async () => {
    const { panel, hear } = await laidOut();
    withKeys = {};
    type(panel, "p");
    expect(panel.isPicking).toBe(false);
    await hear("focus");
    type(panel, "p");
    expect(panel.isPicking).toBe(true);
  });

  for (const [name, isElsewhere] of Object.entries({ "leaves the keyboard with a terminal that took it meanwhile": true, "takes the keyboard back when nothing else did": false })) {
    test(`a menu that closes on the way ${name}`, async () => {
      const panel = await ready();
      await openCard(panel, "/code/tide");
      panel.openDrawMenu(true, cx);
      const works = [];
      panel.pin({ folder: "/code/harbour", on: null, label: "harbour" }, { ...cx, spawn: (work) => works.push(work) });
      expect([panel.isDrawMenuOpen, panel.handle.is_focused()]).toEqual([false, false]);
      const terminal = {};
      if (isElsewhere) withKeys = terminal;
      works.forEach((work) => work(cx));
      await settle();
      expect([withKeys === terminal, panel.handle.is_focused()]).toEqual([isElsewhere, !isElsewhere]);
    });
  }

  test("the keyboard stays where it is when another project comes in view and no menu was open", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    const elsewhere = {};
    withKeys = elsewhere;
    panel.pin({ folder: "/code/harbour", on: null, label: "harbour" }, cx);
    await settle();
    expect(withKeys).toBe(elsewhere);
  });

  test("names the calls that drawing again takes by the parts the chart has", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    panel.askAgain(cx);
    const parts = new Set([...panel.chart.files.values()].map((file) => file.n));
    expect(parts.size).toBeGreaterThan(2);
    expect(wordsIn(panel.render(cx)).join("\n")).toContain(`describes all ${panel.chart.files.size} files: about ${parts.size + 1} calls`);
  });

  test("asks one thing at a time: about a web page or about drawing again", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    const asking = () => [panel.isAskingPage(), panel.isAskingAgain];
    panel.askPage(cx);
    panel.askAgain(cx);
    expect(asking()).toEqual([false, true]);
    panel.askPage(cx);
    expect(asking()).toEqual([true, false]);
  });
});

describe("questions and explanations stay on the chart they are about", () => {
  const HERE = ["/code/tide", null];
  const LAPTOP = ["/code/tide", "laptop"];
  const FERRY = ["/code/ferry", null];
  const said = { status: "done", answer: "Yes.", cards: [], startedAt: before(1), chart: before(2) };
  const explanation = { ...said, id: "2", card: "n:api" };
  const beingMade = { ...explanation, status: "asking", answer: "", startedAt: before(0) };
  let held;
  let answers;
  let asked;
  let told;
  let broken;
  let startCode;

  beforeEach(() => {
    held = new Map();
    asked = [];
    const { exec } = herdr;
    startCode = 0;
    told = [];
    broken = new Set();
    herdr.notify = ({ body }) => told.push(body);
    answers = { [FIND_ASKS]: { "/code/tide": { ...said, id: "1", card: null, focus: null, question: "Which tides?" } }, [FIND_EXPLAIN]: { "/code/tide": explanation } };
    herdr.exec = async (...all) => {
      const [, script, , folder] = all[1];
      const found = answers[script]?.[folder] ? JSON.stringify(answers[script][folder]) : "";
      if (held.has(script)) await new Promise((resolve) => held.get(script).push(resolve));
      if (broken.has(script)) throw new Error("no answer");
      if (script === START_ASK) {
        asked.push([folder, JSON.parse(all[1].at(-1)).card]);
        return { code: startCode, stdout: "", stderr: "no claude here" };
      }
      if (!answers[script]) return exec(...all);
      return { code: 0, stderr: "", stdout: found };
    };
  });

  const pin = (panel, [folder, on]) => panel.pin({ folder, on, label: "x" }, cx);
  const go = async (panel, place) => {
    pin(panel, place);
    for (let draw = 0; draw < 3; draw += 1) {
      await settle();
      panel.render(cx);
    }
  };
  const at = async (place) => {
    const panel = await ready();
    await openCard(panel, "/code/ferry");
    await go(panel, place);
    return panel;
  };
  const hold = (script) => {
    const waiting = [];
    held.set(script, waiting);
    return async () => {
      held.delete(script);
      waiting.forEach((goOn) => goOn());
      await settle();
    };
  };
  const late = async (script, start) => {
    const waiting = [];
    held.set(script, waiting);
    await start();
    await settle();
    held.delete(script);
    expect(waiting).toHaveLength(1);
    return async () => {
      waiting[0]();
      await settle();
    };
  };
  const shown = (panel) => words(panel).filter((one) => one === "Which tides?").length;
  const pick = async (panel, isAsked = false) => {
    panel.selected = "n:api";
    panel.explainSoon(cx, isAsked);
    await settle();
  };
  const explained = (panel) => (panel.explanation?.card === panel.selected ? panel.explanation?.answer ?? null : null);

  test("the questions asked here are not on the chart of the other machine, and are back here", async () => {
    const panel = await at(HERE);
    const seen = [shown(panel)];
    for (const place of [LAPTOP, HERE, FERRY, HERE]) {
      await go(panel, place);
      seen.push(shown(panel));
    }
    expect(seen).toEqual([1, 0, 1, 0, 1]);
  });

  test("the questions asked here show when the other machine's chart was opened first", async () => {
    const panel = await at(LAPTOP);
    expect(shown(panel)).toBe(0);
    await go(panel, HERE);
    expect(shown(panel)).toBe(1);
  });

  test("the questions are not read again while the project stays the same", async () => {
    for (const place of [HERE, LAPTOP]) {
      const panel = await at(place);
      const load = spyOn(panel, "loadAsks");
      panel.refresh(cx);
      await settle();
      expect(load).not.toHaveBeenCalled();
    }
  });

  for (const [name, place] of Object.entries({ "the other machine": LAPTOP, "another folder": FERRY })) {
    test(`questions that come in late stay off the chart of ${name}`, async () => {
      const panel = await at(HERE);
      const comeIn = await late(FIND_ASKS, () => panel.loadAsks(cx));
      await go(panel, place);
      await comeIn();
      expect(shown(panel)).toBe(0);
    });

    test(`an explanation that comes in late stays off the same card on the chart of ${name}`, async () => {
      for (const isAsked of [false, true]) {
        const panel = await at(HERE);
        const comeIn = await late(FIND_EXPLAIN, () => pick(panel, isAsked));
        await go(panel, place);
        await pick(panel);
        await comeIn();
        expect([panel.selected, explained(panel)]).toEqual(["n:api", null]);
      }
      expect(asked).toEqual([]);
    });

    test(`going back to the chart of ${name} and here again shows each its own explanation of the card picked`, async () => {
      const panel = await at(place);
      await pick(panel);
      await go(panel, HERE);
      await pick(panel);
      const seen = [explained(panel)];
      for (const next of [place, HERE]) {
        await go(panel, next);
        expect(panel.selected).toBe("n:api");
        seen.push(explained(panel));
      }
      expect(seen).toEqual(["Yes.", null, "Yes."]);
    });
  }

  test("questions that came in while you looked at the other machine show when you are back before its chart is read", async () => {
    const panel = await at(LAPTOP);
    const comeIn = await late(FIND_ASKS, () => go(panel, HERE));
    const read = await late(FIND_MAP, () => pin(panel, LAPTOP));
    await comeIn();
    pin(panel, HERE);
    await read();
    expect([panel.place.on, shown(panel)]).toEqual([null, 1]);
  });

  test("questions that come in late do not have those of the project in view read again", async () => {
    const panel = await at(HERE);
    const comeIn = await late(FIND_ASKS, () => panel.loadAsks(cx));
    await go(panel, FERRY);
    await comeIn();
    const load = spyOn(panel, "loadAsks");
    panel.refresh(cx);
    await settle();
    expect(load).not.toHaveBeenCalled();
  });

  test("the other machine's chart shows no explanation while the one here is read for the first time", async () => {
    const panel = await at(LAPTOP);
    await pick(panel);
    const read = await late(FIND_MAP, () => pin(panel, HERE));
    expect([panel.place.on, panel.selected, explained(panel)]).toEqual([null, "n:api", null]);
    await read();
    await pick(panel);
    expect(explained(panel)).toBe("Yes.");
  });

  test("an explanation being made does not mark the same card of the project you moved to as being read", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": beingMade };
    const panel = await at(HERE);
    const comeIn = await late(FIND_EXPLAIN, () => pick(panel));
    await go(panel, ["/code/lighthouse", null]);
    await comeIn();
    expect([panel.chart.name, [...panel.cardsRead()]]).toEqual(["Lighthouse", []]);
  });

  test("a card found without an explanation leaves that of the same card where you moved to", async () => {
    answers[FIND_EXPLAIN] = { "/code/ferry": { ...explanation, answer: "It sails.", chart: before(30) } };
    const panel = await at(HERE);
    const comeIn = await late(FIND_EXPLAIN, () => pick(panel));
    await go(panel, FERRY);
    await pick(panel);
    await comeIn();
    expect(explained(panel)).toBe("It sails.");
  });

  for (const [name, visits, place] of [
    ["to the other machine", [], LAPTOP],
    ["back to the other machine", [LAPTOP], LAPTOP],
    ["back to another folder", [FERRY], FERRY],
  ]) {
    for (const code of [0, 1]) {
      test(`an explanation asked for is ${code ? "tried" : "made"} once when you move ${name} at once, and shows nothing there`, async () => {
        startCode = code;
        answers[FIND_EXPLAIN] = { "/code/ferry": beingMade };
        const panel = await at(HERE);
        for (const visit of visits) {
          await go(panel, visit);
          await pick(panel);
        }
        await go(panel, HERE);
        await pick(panel);
        const comeIn = await late(FIND_EXPLAIN, () => pick(panel, true));
        await go(panel, place);
        const own = panel.explanation;
        await comeIn();
        expect(asked).toEqual([["/code/tide", "n:api"]]);
        expect(panel.explanation).toEqual(own);
        expect(told).toEqual(code ? ["The explanation of Server could not be made: no claude here"] : []);
      });
    }
  }

  for (const [name, script, isAskedAgain] of [["looked up", FIND_EXPLAIN, false], ["looked up", FIND_EXPLAIN, true], ["started", START_ASK, false], ["started", START_ASK, true]]) {
    test(`an explanation asked for is made once when you leave and come back while it is ${name}${isAskedAgain ? ", and ask again" : ""}`, async () => {
      answers[FIND_EXPLAIN] = {};
      const panel = await at(HERE);
      await pick(panel);
      const goOn = hold(script);
      await pick(panel, true);
      await go(panel, FERRY);
      await go(panel, HERE);
      if (isAskedAgain) panel.explainSoon(cx, true);
      await goOn();
      expect(asked).toEqual([["/code/tide", "n:api"]]);
      expect([panel.selected, panel.explanation?.status]).toEqual(["n:api", "asking"]);
    });
  }

  test("asking for an explanation twice and moving on at once makes it once", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    await pick(panel);
    const goOn = hold(FIND_EXPLAIN);
    panel.explainSoon(cx, true);
    panel.explainSoon(cx, true);
    await go(panel, FERRY);
    await goOn();
    expect(asked).toEqual([["/code/tide", "n:api"]]);
  });

  test("an explanation that could not be started says so on its card, also when you left and came back", async () => {
    answers[FIND_EXPLAIN] = {};
    startCode = 1;
    const panel = await at(HERE);
    const goOn = hold(START_ASK);
    await pick(panel, true);
    await go(panel, FERRY);
    await go(panel, HERE);
    await goOn();
    expect([panel.explanation, told]).toEqual([{ card: "n:api", status: "failed", error: "no claude here" }, []]);
    expect([...panel.cardsRead()]).toEqual([]);
  });

  test("an explanation being started does not show on the same card of the project you moved to", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(FERRY);
    await pick(panel);
    await go(panel, HERE);
    const goOn = hold(START_ASK);
    await pick(panel, true);
    await go(panel, FERRY);
    expect(panel.explanation).toEqual({ card: "n:api", status: "none" });
    await goOn();
    expect(panel.explanation).toEqual({ card: "n:api", status: "none" });
  });

  test("an explanation asked for is made when you pick another card at once, which keeps its own", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    const comeIn = await late(FIND_EXPLAIN, () => pick(panel, true));
    panel.selected = "n:site";
    panel.explainSoon(cx);
    await settle();
    await comeIn();
    expect(asked).toEqual([["/code/tide", "n:api"]]);
    expect(panel.explanation).toEqual({ card: "n:site", status: "none" });
  });

  test("the explanation looked up last is the one shown", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    const comeIn = await late(FIND_EXPLAIN, () => pick(panel));
    answers[FIND_EXPLAIN] = { "/code/tide": explanation };
    await pick(panel);
    await comeIn();
    expect(explained(panel)).toBe("Yes.");
  });

  test("questions looked for on the way to the other machine are there when you turn back", async () => {
    const panel = await at(HERE);
    const read = await late(FIND_MAP, () => pin(panel, LAPTOP));
    panel.loadAsks(cx);
    await settle();
    pin(panel, HERE);
    await read();
    expect([panel.place.on, shown(panel)]).toEqual([null, 1]);
  });

  test("a chart you go back to has its own questions at once, also while its project does not answer", async () => {
    const panel = await at(LAPTOP);
    await go(panel, HERE);
    for (const [place, count] of [[LAPTOP, 0], [HERE, 1], [FERRY, 0], [HERE, 1]]) {
      const goOn = hold(FIND_MAP);
      await go(panel, place);
      expect([place, shown(panel)]).toEqual([place, count]);
      await goOn();
      expect([place, shown(panel)]).toEqual([place, count]);
    }
  });

  for (const code of [0, 1]) {
    test(`an explanation being started when an update comes in ${code ? "says that it could not be" : "shows once it is made"}`, async () => {
      answers[FIND_EXPLAIN] = {};
      startCode = code;
      const panel = await at(HERE);
      const goOn = hold(START_ASK);
      await pick(panel, true);
      disk["/code/tide"].chart = chartOf("Tide tables", 1);
      panel.refresh(cx);
      await settle();
      expect([panel.chart.meta.generatedAt, panel.explanation?.status]).toEqual([before(1), "asking"]);
      await goOn();
      expect(panel.explanation?.status).toBe(code ? "failed" : "asking");
      if (code) return;
      answers[FIND_EXPLAIN] = { "/code/tide": { ...explanation, startedAt: before(0), chart: before(1) } };
      await settle();
      expect(explained(panel)).toBe("Yes.");
    });
  }

  test("an explanation started but not yet written shows as being made when you come back, and is made once", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    const goOn = hold(START_ASK);
    await pick(panel, true);
    await go(panel, FERRY);
    await goOn();
    await go(panel, HERE);
    expect([panel.selected, panel.explanation?.status]).toEqual(["n:api", "asking"]);
    await pick(panel, true);
    expect(asked).toEqual([["/code/tide", "n:api"]]);
    answers[FIND_EXPLAIN] = { "/code/tide": { ...explanation, startedAt: before(0) } };
    await settle();
    expect(explained(panel)).toBe("Yes.");
  });

  test("an explanation made while you were away can be asked for again once it is gone", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    await pick(panel, true);
    await go(panel, FERRY);
    answers[FIND_EXPLAIN] = { "/code/tide": { ...explanation, startedAt: before(0) } };
    await go(panel, HERE);
    expect(explained(panel)).toBe("Yes.");
    answers[FIND_EXPLAIN] = {};
    await pick(panel, true);
    expect(asked).toHaveLength(2);
  });

  test("two terminals in one project keep the reply, the failed question and the failed explanation", async () => {
    const SRC = ["/code/tide/src", null];
    answers[FIND_EXPLAIN] = {};
    startCode = 1;
    const panel = await at(HERE);
    await pick(panel, true);
    const question = { id: "9", question: "Why?", card: "n:api", focus: null, status: "failed", error: "no claude here" };
    panel.asks = [question, ...panel.asks];
    panel.reply(question, cx);
    const kept = () => [panel.folder, panel.asks.map((one) => one.id), panel.replyHere()?.id, panel.explanation?.status];
    expect(kept()).toEqual(["/code/tide", ["9", "1"], "9", "failed"]);
    for (const place of [SRC, HERE, SRC, HERE]) {
      await go(panel, place);
      expect(kept()).toEqual(["/code/tide", ["9", "1"], "9", "failed"]);
    }
  });

  test("two terminals in one project each show the explanation of their own card", async () => {
    const panel = await at(HERE);
    panel.pin(null, cx);
    const terminalIn = async (folder) => {
      herdr.spaces()[0].folder = folder;
      for (let draw = 0; draw < 3; draw += 1) {
        panel.render(cx);
        await settle();
      }
    };
    await terminalIn("/code/tide/src");
    await pick(panel);
    expect(explained(panel)).toBe("Yes.");
    await terminalIn("/code/tide");
    panel.selected = "n:site";
    panel.explainSoon(cx);
    await settle();
    await terminalIn("/code/tide/src");
    expect([panel.selected, explained(panel)]).toEqual(["n:api", "Yes."]);
  });

  for (const [name, place] of Object.entries({ "another machine": LAPTOP, "another folder": ["/code/lighthouse", null] })) {
    test(`a question and an explanation that fail while the chart of ${name} is read say so in a message`, async () => {
      answers[FIND_EXPLAIN] = {};
      startCode = 1;
      const panel = await at(HERE);
      Object.assign(panel.question, { value: () => "Why?", set_value() {} });
      const goOn = hold(START_ASK);
      await pick(panel, true);
      panel.ask(cx);
      await settle();
      const read = await late(FIND_MAP, () => pin(panel, place));
      await goOn();
      expect(told.sort()).toEqual(["The explanation of Server could not be made: no claude here", "Your question about Tide tables could not be asked: no claude here"]);
      await read();
      expect(told).toHaveLength(2);
    });
  }

  for (const [name, place] of Object.entries({
    "the chart of another folder is taken in": ["/code/lighthouse", null],
    "the chart of another machine is taken in": LAPTOP,
    "a folder without a project comes in view": ["/elsewhere", null],
  })) {
    test(`a question that fails while ${name} says so in a message`, async () => {
      startCode = 1;
      const panel = await at(HERE);
      Object.assign(panel.question, { value: () => "Why?", set_value() {} });
      const waiting = [];
      held.set(START_ASK, waiting);
      panel.ask(cx);
      await settle();
      pin(panel, place);
      await Bun.sleep(0);
      expect(panel.chart).toBe(null);
      waiting[0]();
      await Bun.sleep(0);
      expect(told).toEqual(["Your question about Tide tables could not be asked: no claude here"]);
      await settle();
      expect([told.length, panel.asks.some((one) => one.question === "Why?")]).toEqual([1, false]);
      for (const back of [HERE, FERRY, HERE]) await go(panel, back);
      expect(panel.asks.map((one) => [one.question, one.status, one.error])).toEqual([["Why?", "failed", "no claude here"], ["Which tides?", "done", undefined]]);
    });
  }

  test("a question still being asked when you leave and come back is there, and says there that it failed", async () => {
    startCode = 1;
    const panel = await at(HERE);
    Object.assign(panel.question, { value: () => "Why?", set_value() {} });
    const goOn = hold(START_ASK);
    panel.ask(cx);
    await go(panel, FERRY);
    await go(panel, HERE);
    const listed = () => panel.asks.map((one) => [one.question, one.status]);
    expect(listed()).toEqual([["Why?", "asking"], ["Which tides?", "done"]]);
    answers[FIND_ASKS]["/code/tide"].id = String(Date.now() + 1);
    panel.loadAsks(cx);
    await Bun.sleep(0);
    expect(listed()).toEqual([["Which tides?", "done"], ["Why?", "asking"]]);
    answers[FIND_ASKS]["/code/tide"].id = "1";
    await goOn();
    panel.loadAsks(cx);
    await settle();
    expect([listed(), told]).toEqual([[["Why?", "failed"], ["Which tides?", "done"]], []]);
  });

  test("a question that is on disk before it is known to have started is listed once", async () => {
    const panel = await at(HERE);
    Object.assign(panel.question, { value: () => "Why?", set_value() {} });
    const goOn = hold(START_ASK);
    panel.ask(cx);
    answers[FIND_ASKS]["/code/tide"] = { ...beingMade, id: panel.asks[0].id, card: null, focus: null, question: "Why?", pid: 71 };
    panel.loadAsks(cx);
    await Bun.sleep(0);
    expect(panel.asks.map((one) => [one.question, one.pid])).toEqual([["Why?", 71]]);
    await goOn();
    expect(panel.asks.map((one) => [one.question, one.pid])).toEqual([["Why?", 71]]);
  });

  test("a question that was asked is listed as it is on disk from then on", async () => {
    const panel = await at(HERE);
    Object.assign(panel.question, { value: () => "Why?", set_value() {} });
    const goOn = hold(START_ASK);
    panel.ask(cx);
    await go(panel, FERRY);
    await goOn();
    await go(panel, HERE);
    expect(panel.asks.map((one) => one.question)).toEqual(["Why?", "Which tides?"]);
    const { id } = panel.asks[1];
    answers[FIND_ASKS]["/code/tide"] = { ...said, id: String(Date.now()), card: null, focus: null, question: "Why?", status: "asking", startedAt: before(0) };
    panel.loadAsks(cx);
    await settle();
    expect([id, panel.asks.map((one) => [one.question, one.status])]).toEqual(["1", [["Why?", "asking"]]]);
  });

  test("an explanation being written stays one, and is not made again, while its record cannot be read", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": beingMade };
    const panel = await at(HERE);
    panel.selected = "n:api";
    panel.explainSoon(cx);
    await Bun.sleep(0);
    answers[FIND_EXPLAIN] = {};
    for (const isAsked of [false, true]) {
      panel.explainSoon(cx, isAsked);
      await Bun.sleep(0);
      expect([panel.explanation?.status, asked]).toEqual(["asking", []]);
    }
    answers[FIND_EXPLAIN] = { "/code/tide": explanation };
    await settle();
    expect([explained(panel), panel.askedHere().reading.size]).toEqual(["Yes.", 0]);
    await Bun.sleep(0);
    panel.explainSoon(cx);
    await Bun.sleep(0);
    expect([explained(panel), panel.askedHere().reading.size]).toEqual(["Yes.", 0]);
  });

  test("an explanation asked for is made when you pick another card and come back while it is looked up", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    const comeIn = await late(FIND_EXPLAIN, () => pick(panel, true));
    panel.selected = "n:site";
    panel.explainSoon(cx);
    await settle();
    await pick(panel);
    expect(panel.explanation).toEqual({ card: "n:api", status: "asking" });
    await comeIn();
    expect(asked).toEqual([["/code/tide", "n:api"]]);
    answers[FIND_EXPLAIN] = { "/code/tide": { ...explanation, startedAt: before(0) } };
    await settle();
    expect(explained(panel)).toBe("Yes.");
  });

  test("the other machine's chart gets no explanation from here when you come back before the one here was read", async () => {
    const panel = await at(LAPTOP);
    await pick(panel);
    const read = await late(FIND_MAP, async () => {
      pin(panel, HERE);
      await settle();
      pin(panel, ["/code/lighthouse", null]);
      await settle();
      pin(panel, HERE);
    });
    expect([panel.place.on, panel.chartOn, panel.selected, panel.explanation]).toEqual([null, "laptop", "n:api", null]);
    await pick(panel, true);
    Object.assign(panel.question, { value: () => "Why?", set_value() {} });
    panel.ask(cx);
    await settle();
    expect([asked, panel.explanation, panel.asks]).toEqual([[], null, []]);
    await read();
    expect(panel.chartOn).toBe(null);
  });

  for (const [name, leaveCard] of Object.entries({
    "going up a level": (panel) => panel.up(cx),
    "going up by the trail": (panel) => panel.goTo(null, cx),
  })) {
    test(`${name} shows what was explained about the card you were in`, async () => {
      const panel = await at(HERE);
      await pick(panel);
      panel.showLevel("api", null, cx);
      await settle();
      leaveCard(panel);
      expect([panel.selected, explained(panel)]).toEqual(["n:api", "Yes."]);
      panel.showLevel("api", null, cx);
      await go(panel, FERRY);
      await go(panel, HERE);
      expect([panel.focus, panel.selected]).toEqual(["api", null]);
      leaveCard(panel);
      await settle();
      expect([panel.selected, explained(panel)]).toEqual(["n:api", "Yes."]);
    });
  }

  const inside = async (panel) => {
    panel.showLevel("api", null, cx);
    await settle();
    expect([panel.focus, panel.selected]).toEqual(["api", null]);
  };

  test("an explanation that comes in while you are inside its card is there when you go up", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": beingMade };
    const panel = await at(HERE);
    await pick(panel);
    expect(panel.explanation.status).toBe("asking");
    await inside(panel);
    answers[FIND_EXPLAIN] = { "/code/tide": explanation };
    await settle();
    expect(panel.askedHere().news.has("n:api")).toBe(true);
    panel.up(cx);
    await settle();
    expect([explained(panel), panel.askedHere().news.has("n:api")]).toEqual(["Yes.", false]);
  });

  test("going up shows no explanation of a chart that was drawn again while you were inside", async () => {
    const panel = await at(HERE);
    await pick(panel);
    await inside(panel);
    disk["/code/tide"].chart = chartOf("Tide tables", 1);
    panel.refresh(cx);
    await settle();
    expect([panel.focus, panel.selected, panel.chart.meta.generatedAt]).toEqual(["api", null, before(1)]);
    panel.up(cx);
    await settle();
    expect(panel.explanation).toEqual({ card: "n:api", status: "none" });
  });

  test("a failed explanation is still told on its card when you go inside and up again", async () => {
    answers[FIND_EXPLAIN] = {};
    startCode = 1;
    const panel = await at(HERE);
    await pick(panel, true);
    await inside(panel);
    panel.up(cx);
    await settle();
    expect(panel.explanation).toEqual({ card: "n:api", status: "failed", error: "no claude here" });
  });

  for (const [name, isBack] of Object.entries({ after: false, before: true })) {
    test(`an explanation you stopped can be asked for again when you come back ${name} the stop is through`, async () => {
      answers[FIND_EXPLAIN] = {};
      answers[STOP_ASK] = {};
      const panel = await at(HERE);
      await pick(panel, true);
      answers[FIND_EXPLAIN] = { "/code/tide": { ...beingMade, pid: 71, startedAt: before(-1) } };
      await settle();
      expect(panel.explanation.pid).toBe(71);
      const goOn = await late(STOP_ASK, async () => {
        panel.stopExplaining(cx);
        await go(panel, FERRY);
        answers[FIND_EXPLAIN] = { "/code/tide": { ...beingMade, status: "stopped" } };
        if (isBack) await go(panel, HERE);
      });
      const { after } = cx.timer;
      cx.timer.after = () => {};
      await goOn();
      if (!isBack) await go(panel, HERE);
      cx.timer.after = after;
      expect(panel.explanation).toEqual({ card: "n:api", status: "none" });
      asked.length = 0;
      await pick(panel, true);
      expect(asked).toEqual([["/code/tide", "n:api"]]);
    });
  }

  test("a stop that comes through in another project leaves the explanation being made there alone", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": { ...beingMade, pid: 71 }, "/code/ferry": { ...beingMade, pid: 72 } };
    answers[STOP_ASK] = {};
    const panel = await at(HERE);
    await pick(panel);
    const waiting = [];
    held.set(STOP_ASK, waiting);
    panel.stopExplaining(cx);
    await go(panel, FERRY);
    await pick(panel);
    waiting[0]();
    await Bun.sleep(0);
    expect(panel.explanation).toMatchObject({ card: "n:api", status: "asking", pid: 72 });
    answers[FIND_EXPLAIN]["/code/ferry"] = { ...explanation, answer: "Ferries.", chart: panel.chart.meta.generatedAt };
    await settle();
    expect(explained(panel)).toBe("Ferries.");
  });

  for (const [name, isAway] of Object.entries({ "": false, " and the same card of another project is being read": true })) {
    test(`an explanation asked for is made when the one being written ends without one while it is looked up${name}`, async () => {
      answers[FIND_EXPLAIN] = { "/code/tide": beingMade, "/code/ferry": beingMade };
      const panel = await at(HERE);
      await pick(panel);
      answers[FIND_EXPLAIN]["/code/tide"] = { ...beingMade, status: "failed", error: "out of words" };
      const waiting = [];
      held.set(FIND_EXPLAIN, waiting);
      panel.explainSoon(cx, true);
      held.delete(FIND_EXPLAIN);
      await settle();
      if (isAway) {
        await go(panel, FERRY);
        await pick(panel);
        expect(panel.askedHere().reading.has("n:api")).toBe(true);
      }
      expect([waiting.length, asked]).toEqual([1, []]);
      waiting[0]();
      await Bun.sleep(0);
      expect(asked).toEqual([["/code/tide", "n:api"]]);
      answers[FIND_EXPLAIN]["/code/tide"] = { ...explanation, startedAt: before(0) };
      if (isAway) await go(panel, HERE);
      await settle();
      expect(explained(panel)).toBe("Yes.");
    });
  }

  test("a project opened for the first time has nothing of the explanation on the chart before", async () => {
    answers[FIND_EXPLAIN] = { "/code/ferry": explanation };
    startCode = 1;
    const panel = await ready();
    await openCard(panel, "/code/tide");
    await pick(panel, true);
    expect(panel.explanation.status).toBe("failed");
    await go(panel, FERRY);
    expect([panel.chart.name, panel.explanation]).toEqual(["Ferry planner", null]);
    await inside(panel);
    panel.up(cx);
    await settle();
    expect(panel.explanation.error).toBe(undefined);
  });

  test("a card of the project you moved to is not marked as being read for the one before", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": beingMade };
    const panel = await at(HERE);
    await pick(panel);
    expect([...panel.cardsRead()]).toEqual(["n:api"]);
    await go(panel, ["/code/lighthouse", null]);
    expect([panel.chart.name, [...panel.cardsRead()]]).toEqual(["Lighthouse", []]);
    await go(panel, HERE);
    await go(panel, ["/elsewhere", null]);
    expect([panel.chart, panel.explanation]).toEqual([null, null]);
  });

  for (const [name, place] of Object.entries({ "another project": ["/code/lighthouse", null], "another machine": LAPTOP, "a folder without a project": ["/elsewhere", null] })) {
    test(`the questions are read again when you turn back while ${name} is taken in`, async () => {
      const panel = await ready();
      await openCard(panel, "/code/ferry");
      answers[FIND_ASKS]["/code/tide"] = { ...said, id: "2", card: null, focus: null, question: "And now?" };
      const seen = () => panel.asks.some((one) => one.id === "2");
      const waiting = [];
      held.set(FIND_ASKS, waiting);
      await go(panel, HERE);
      held.delete(FIND_ASKS);
      expect([panel.chart.name, seen()]).toEqual(["Tide tables", false]);
      pin(panel, place);
      await Bun.sleep(0);
      expect(panel.chart).toBe(null);
      waiting.forEach((goOn) => goOn());
      await Bun.sleep(0);
      expect(panel.chart).toBe(null);
      await go(panel, HERE);
      expect(seen()).toBe(true);
    });
  }

  for (const [name, place] of Object.entries({ "another machine": LAPTOP, "another project": FERRY, "a project opened for the first time": ["/code/lighthouse", null], "a folder without a project": ["/elsewhere", null] })) {
    test(`a question that could not be asked and a reply you began are there again after ${name}`, async () => {
      startCode = 1;
      const panel = await at(HERE);
      Object.assign(panel.question, { value: () => "Why?", set_value() {} });
      panel.ask(cx);
      await settle();
      panel.reply(panel.asks.find((one) => one.id === "1"), cx);
      const kept = () => [panel.asks.map((one) => [one.question, one.status]), panel.replyHere()?.id];
      const before = [[["Why?", "failed"], ["Which tides?", "done"]], "1"];
      expect(kept()).toEqual(before);
      for (const next of [place, HERE, place, HERE]) {
        await go(panel, next);
        if (next === HERE) expect(kept()).toEqual(before);
        else expect(panel.asks.some((one) => one.question === "Why?")).toBe(false);
      }
      answers[FIND_ASKS]["/code/tide"] = { ...said, id: String(Date.now() + 1), card: null, focus: null, question: "And now?" };
      panel.loadAsks(cx);
      await settle();
      expect(panel.asks.map((one) => [one.question, one.status])).toEqual([["And now?", "done"], ["Why?", "failed"]]);
    });
  }

  test("a question whose answer failed is listed once, however often the questions are read", async () => {
    Object.assign(answers[FIND_ASKS]["/code/tide"], { status: "failed", error: "it gave no answer" });
    const panel = await at(HERE);
    for (const place of [LAPTOP, HERE]) await go(panel, place);
    expect(panel.asks.map((one) => one.id)).toEqual(["1"]);
  });

  test("an explanation asked for is made for the new chart when one is drawn while it is looked up", async () => {
    const panel = await at(HERE);
    const comeIn = await late(FIND_EXPLAIN, () => pick(panel, true));
    disk["/code/tide"].chart = chartOf("Tide tables", 1);
    panel.refresh(cx);
    await settle();
    expect([panel.chart.meta.generatedAt, panel.selected, asked]).toEqual([before(1), "n:api", []]);
    await comeIn();
    expect([asked, explained(panel)]).toEqual([[["/code/tide", "n:api"]], null]);
    answers[FIND_EXPLAIN] = { "/code/tide": { ...explanation, answer: "New.", chart: before(1), startedAt: before(0) } };
    await settle();
    expect(explained(panel)).toBe("New.");
  });

  test("a card picked again while the other machine cannot be reached is explained when you turn back", async () => {
    const panel = await at(HERE);
    await pick(panel);
    await go(panel, ["/code/tide", "gone"]);
    panel.selected = null;
    await pick(panel);
    expect([panel.place.on, panel.chartOn, panel.chart.name, panel.explanation]).toEqual(["gone", null, "Tide tables", null]);
    await go(panel, HERE);
    expect([panel.selected, explained(panel)]).toEqual(["n:api", "Yes."]);
  });

  const earlier = { ...beingMade, startedAt: before(0.2) };
  const ended = { ...earlier, status: "failed", error: "out of words" };

  test("an explanation asked for again is made once, also when you leave and come back before it is written", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": earlier };
    const panel = await at(HERE);
    await pick(panel);
    expect(panel.askedHere().reading.has("n:api")).toBe(true);
    answers[FIND_EXPLAIN] = { "/code/tide": ended };
    const waiting = [];
    held.set(FIND_EXPLAIN, waiting);
    panel.explainSoon(cx, true);
    held.delete(FIND_EXPLAIN);
    await settle();
    waiting[0]();
    await settle();
    await go(panel, FERRY);
    await go(panel, HERE);
    expect([panel.explanation, asked.length]).toEqual([{ card: "n:api", status: "asking" }, 1]);
    await pick(panel, true);
    expect(asked).toHaveLength(1);
  });

  test("an explanation asked for right after the one before ended is followed until it is there", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": earlier };
    const panel = await at(HERE);
    await pick(panel);
    expect(panel.askedHere().reading.has("n:api")).toBe(true);
    answers[FIND_EXPLAIN] = { "/code/tide": ended };
    panel.explainSoon(cx, true);
    await Bun.sleep(0);
    await Bun.sleep(0);
    expect([asked.length, panel.explanation?.status]).toEqual([1, "asking"]);
    await settle();
    expect(panel.explanation.status).toBe("asking");
    answers[FIND_EXPLAIN] = { "/code/tide": { ...explanation, startedAt: before(0) } };
    await settle();
    expect(explained(panel)).toBe("Yes.");
  });

  test("an explanation being written that you ask for again is still told of when you are at another card", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": beingMade };
    const panel = await at(HERE);
    await pick(panel);
    panel.explainSoon(cx, true);
    panel.selected = "n:site";
    await settle();
    expect(asked).toEqual([]);
    answers[FIND_EXPLAIN] = { "/code/tide": explanation };
    await settle();
    expect(panel.askedHere().news.has("n:api")).toBe(true);
    await pick(panel);
    expect(explained(panel)).toBe("Yes.");
  });

  test("an explanation being started stays one when you look at its card again and then leave and come back", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    await pick(panel, true);
    await pick(panel);
    await go(panel, FERRY);
    await go(panel, HERE);
    expect([panel.explanation, asked.length]).toEqual([{ card: "n:api", status: "asking" }, 1]);
  });

  test("an explanation being written that you ask for again is not followed in the project you moved to", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": beingMade };
    const panel = await at(HERE);
    await pick(panel);
    const waiting = [];
    held.set(FIND_EXPLAIN, waiting);
    panel.explainSoon(cx, true);
    held.delete(FIND_EXPLAIN);
    await go(panel, FERRY);
    waiting[0]();
    await Bun.sleep(0);
    expect([panel.chart.name, panel.askedHere().reading.size, asked]).toEqual(["Ferry planner", 0, []]);
  });

  test("a look at an explanation being made that fails after you moved on changes nothing", async () => {
    answers[FIND_EXPLAIN] = { "/code/ferry": { ...explanation, answer: "Ferries.", chart: before(30) } };
    const panel = await at(HERE);
    await pick(panel, true);
    const waiting = [];
    held.set(FIND_EXPLAIN, waiting);
    later.splice(0).forEach((work) => work(cx));
    await Bun.sleep(0);
    held.delete(FIND_EXPLAIN);
    expect([waiting.length, asked.length]).toEqual([1, 1]);
    await go(panel, FERRY);
    await pick(panel);
    broken.add(FIND_EXPLAIN);
    waiting[0]();
    await Bun.sleep(0);
    broken.clear();
    expect(explained(panel)).toBe("Ferries.");
    await go(panel, HERE);
    expect(panel.explanation).toEqual({ card: "n:api", status: "asking" });
    await pick(panel, true);
    expect(asked).toHaveLength(1);
  });

  test("a look that fails while an explanation is being written does not end the following of it", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": beingMade };
    const panel = await at(HERE);
    await pick(panel);
    broken.add(FIND_EXPLAIN);
    panel.explainSoon(cx);
    await Bun.sleep(0);
    expect(panel.explanation.status).toBe("failed");
    broken.clear();
    answers[FIND_EXPLAIN] = { "/code/tide": explanation };
    await settle();
    expect(explained(panel)).toBe("Yes.");
  });

  test("an explanation that could not be stopped is still followed until it is there", async () => {
    answers[FIND_EXPLAIN] = { "/code/tide": beingMade };
    const panel = await at(HERE);
    await pick(panel);
    panel.stopExplaining(cx);
    await settle();
    expect(panel.explanation.status).toBe("asking");
    answers[FIND_EXPLAIN] = { "/code/tide": explanation };
    await settle();
    expect(explained(panel)).toBe("Yes.");
  });

  test("a failed start stays on its card when a look for its explanation comes in after it", async () => {
    answers[FIND_EXPLAIN] = {};
    startCode = 1;
    const panel = await at(HERE);
    const goOn = hold(START_ASK);
    await pick(panel, true);
    panel.selected = "n:site";
    panel.explainSoon(cx);
    await settle();
    const comeIn = await late(FIND_EXPLAIN, () => pick(panel));
    await goOn();
    expect(panel.explanation).toEqual({ card: "n:api", status: "failed", error: "no claude here" });
    await comeIn();
    expect([panel.explanation, told]).toEqual([{ card: "n:api", status: "failed", error: "no claude here" }, []]);
  });

  test("asking and explaining are off, and say why, while the other machine's chart is still on screen", async () => {
    const REASON = "Asking about a chart needs the project on this computer.";
    const panel = await at(LAPTOP);
    await pick(panel);
    const read = await late(FIND_MAP, () => go(panel, HERE));
    const keysTo = [];
    panel.question.focus = () => keysTo.push("question");
    const state = () => {
      const { canAsk, reason } = panel.askView();
      const { canAsk: hasAskKey, canExplain } = panel.keyState(panel.view(cx));
      return { canAsk, reason, hasAskKey, canExplain, hasButton: words(panel).includes("Explain") };
    };
    Object.assign(panel.askedHere(), { reading: new Map([["n:api", 1]]), news: new Set(["n:site"]) });
    expect([panel.place.on, panel.chartOn, panel.cardsRead().size, panel.cardsWithNews().size]).toEqual([null, "laptop", 0, 0]);
    expect(state()).toEqual({ canAsk: false, reason: REASON, hasAskKey: false, canExplain: false, hasButton: false });
    press(panel, "a");
    press(panel, "m");
    expect([keysTo, panel.isModelOpen]).toEqual([[], false]);
    await read();
    panel.askedHere().reading.clear();
    answers[FIND_EXPLAIN] = {};
    await pick(panel);
    for (let draw = 0; draw < 3; draw += 1) {
      panel.render(cx);
      await settle();
    }
    expect(state()).toEqual({ canAsk: true, reason: "", hasAskKey: true, canExplain: true, hasButton: true });
  });

  test("a failed start is told also when you come back to a project before its chart was read", async () => {
    const LIGHTHOUSE = ["/code/lighthouse", null];
    answers[FIND_EXPLAIN] = {};
    startCode = 1;
    const panel = await at(HERE);
    const goOn = hold(START_ASK);
    await pick(panel, true);
    const read = await late(FIND_MAP, async () => {
      for (const place of [LIGHTHOUSE, FERRY, LIGHTHOUSE]) {
        pin(panel, place);
        await settle();
      }
    });
    await goOn();
    expect(told).toEqual(["The explanation of Server could not be made: no claude here"]);
    await read();
    expect(panel.chart.name).toBe("Lighthouse");
  });

  test("a failed start shows on its card, and in no message, when you turn back before the other chart was read", async () => {
    answers[FIND_EXPLAIN] = {};
    startCode = 1;
    const panel = await at(HERE);
    const goOn = hold(START_ASK);
    await pick(panel, true);
    const read = await late(FIND_MAP, async () => {
      pin(panel, ["/code/lighthouse", null]);
      await settle();
      pin(panel, HERE);
    });
    await goOn();
    expect([panel.explanation?.status, told]).toEqual(["failed", []]);
    await read();
    expect([panel.chart.name, panel.explanation?.status]).toEqual(["Tide tables", "failed"]);
  });

  test("a card whose explanation cannot be looked up says so there, and in no message once you moved on", async () => {
    const panel = await at(HERE);
    broken.add(FIND_EXPLAIN);
    await pick(panel);
    expect(panel.explanation).toEqual({ card: "n:api", status: "failed", error: "no answer" });
    const goOn = hold(FIND_EXPLAIN);
    await pick(panel);
    await go(panel, LAPTOP);
    await goOn();
    expect([panel.explanation, told]).toEqual([null, []]);
  });

  test("an explanation being made goes on when looking for it fails once", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    const goOn = hold(START_ASK);
    await pick(panel, true);
    await go(panel, FERRY);
    broken.add(FIND_EXPLAIN);
    pin(panel, HERE);
    await Bun.sleep(0);
    broken.clear();
    await goOn();
    expect(panel.explanation).toEqual({ card: "n:api", status: "asking" });
    answers[FIND_EXPLAIN] = { "/code/tide": { ...explanation, startedAt: before(0) } };
    await settle();
    expect([explained(panel), asked.length]).toEqual(["Yes.", 1]);
  });

  test("an explanation that never came can be asked for again, also when you were away", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    await pick(panel, true);
    await go(panel, FERRY);
    setSystemTime(NOW + 21000);
    await go(panel, HERE);
    expect(panel.explanation).toMatchObject({ status: "failed", error: "It ended before it began." });
    await pick(panel, true);
    expect(asked).toHaveLength(2);
  });

  test("an explanation that could not be started can be asked for again", async () => {
    answers[FIND_EXPLAIN] = {};
    startCode = 1;
    const panel = await at(HERE);
    for (const _press of [1, 2]) {
      await pick(panel, true);
      expect(panel.explanation).toMatchObject({ card: "n:api", status: "failed", error: "no claude here" });
    }
    expect([asked.length, told]).toEqual([2, []]);
  });

  test("questions looked for on the way here from the other machine show only once the chart does", async () => {
    const panel = await at(LAPTOP);
    const read = await late(FIND_MAP, () => pin(panel, HERE));
    panel.loadAsks(cx);
    await settle();
    expect([panel.place.on, shown(panel)]).toEqual([null, 0]);
    await read();
    expect(shown(panel)).toBe(1);
  });

  test("a question that could not be asked says so, on its chart or in a message once you moved on", async () => {
    startCode = 1;
    for (const place of [HERE, LAPTOP, FERRY]) {
      answers[FIND_ASKS] = {};
      const panel = await at(HERE);
      Object.assign(panel.question, { value: () => "Why?", set_value() {} });
      const goOn = hold(START_ASK);
      panel.ask(cx);
      if (place !== HERE) await go(panel, place);
      await goOn();
      expect([panel.asks.map((one) => one.error), told.splice(0)]).toEqual(place === HERE ? [["no claude here"], []] : [[], ["Your question about Tide tables could not be asked: no claude here"]]);
    }
  });

  test("asking for an explanation twice in a row makes it once", async () => {
    answers[FIND_EXPLAIN] = {};
    const panel = await at(HERE);
    await pick(panel);
    panel.explainSoon(cx, true);
    panel.explainSoon(cx, true);
    await settle();
    expect(asked).toEqual([["/code/tide", "n:api"]]);
  });

  for (const [name, place] of Object.entries({ Lighthouse: ["/code/lighthouse", null], "Ferry planner": FERRY })) {
    test(`the questions of the project before are gone while those of ${name} are read`, async () => {
      const panel = await at(HERE);
      const comeIn = await late(FIND_ASKS, () => go(panel, place));
      expect([panel.chart.name, shown(panel)]).toEqual([name, 0]);
      await comeIn();
      expect(shown(panel)).toBe(0);
    });
  }
});

describe("an update of a big chart", () => {
  const PARTS = Array.from({ length: 8 }, (_, index) => `part${index}`);
  const FILES = Array.from({ length: 20 }, (_, index) => `file${index}.ts`);
  const TURN_MS = 50;
  const armada = (hours) => JSON.stringify({
    ...JSON.parse(chartOf("Armada", hours)),
    nodes: PARTS.map((id) => ({ id, parent: null, label: id, kind: "feature" })),
    files: PARTS.flatMap((id) => FILES.map((name) => ({ p: `${id}/${name}`, n: id, d: "" }))),
    routes: [],
    links: PARTS.flatMap((id, index) => FILES.map((name) => ({ a: `f:${id}/${name}`, b: `f:${PARTS[(index + 1) % PARTS.length]}/${name}`, w: 1, labels: [] }))),
  });
  const go = (panel, focus, picked = null) => {
    panel.showLevel(focus, picked, cx);
    expect(panel.focus).toBe(focus);
  };
  const opened = async () => {
    disk["/code/tide"].chart = armada(2);
    const panel = await ready();
    await openCard(panel, "/code/tide");
    for (const part of PARTS) levelOf(panel.chart, part);
    for (const place of [["part5", "n:part6"], [null]]) go(panel, ...place);
    return panel;
  };
  const updated = async (panel, { lookMs, moves = {} }) => {
    let now = NOW;
    let longest = 0;
    let turns = 0;
    const clock = spyOn(Date, "now").mockImplementation(() => (now += lookMs));
    const turn = async (work) => {
      const since = now;
      work();
      await Bun.sleep(0);
      longest = Math.max(longest, now - since);
    };
    const before = panel.chart;
    disk["/code/tide"].chart = armada(1);
    try {
      await turn(() => panel.refresh(cx));
      while (panel.chart === before && turns < 5000) {
        moves[turns]?.();
        turns += 1;
        await turn(() => later.shift()?.(cx));
      }
      await turn(() => panel.render(cx));
    } finally {
      clock.mockRestore();
    }
    expect(panel.chart).not.toBe(before);
    return { turns, longest };
  };
  const lastTurn = async (lookMs) => (await updated(await opened(), { lookMs })).turns - 1;

  test("works out the level gone into meanwhile a slice at a time, however late, also when you move on again", async () => {
    const last = await lastTurn(5);
    const panel = await opened();
    const { longest } = await updated(panel, { lookMs: 5, moves: { [last]: () => go(panel, "part1"), [last + 2]: () => go(panel, "part4") } });
    expect(longest).toBeLessThan(TURN_MS);
    expect(panel.focus).toBe("part4");
  });

  test("works out the level of a step taken meanwhile a slice at a time", async () => {
    const last = await lastTurn(5);
    const panel = await opened();
    const { longest } = await updated(panel, { lookMs: 5, moves: { [last]: () => [["part1", "n:part2"], [null]].forEach((place) => go(panel, ...place)) } });
    expect(panel.stepTo(-1)).toMatchObject({ focus: "part1", selected: "n:part2" });
    expect(longest).toBeLessThan(TURN_MS);
  });

  test("gives the turn between the levels of the steps, each too small for a slice of its own", async () => {
    const panel = await opened();
    PARTS.forEach((part, index) => go(panel, part, `n:${PARTS[(index + 1) % PARTS.length]}`));
    go(panel, null);
    const { longest } = await updated(panel, { lookMs: 0.4 });
    expect(panel.steps.back.filter((step) => step.selected !== null)).toHaveLength(PARTS.length + 1);
    expect(longest).toBeLessThan(TURN_MS);
  });

  test("an update read while you move to another project is not shown there", async () => {
    const last = await lastTurn(5);
    const panel = await opened();
    const { exec } = herdr;
    herdr.exec = async (...all) => {
      if (all[1].includes("/code/ferry")) await new Promise((resolve) => later.push(resolve));
      return exec(...all);
    };
    await updated(panel, { lookMs: 5, moves: { [last]: () => panel.pin({ folder: "/code/ferry", on: null, label: "ferry" }, cx) } });
    expect(panel.chart?.name).not.toBe("Armada");
    await settle();
    expect(panel.chart.name).toBe("Ferry planner");
  });
});

describe("opening from home", () => {
  test("stays there until the chart is read, and never shows the other one", async () => {
    const panel = await ready();
    expect(panel.chart.name).toBe("Tide tables");
    click(panel.render(cx), "home-:/code/ferry", cx);
    expect(words(panel)).toContain("Your charts");
    expect(allIn(withId(panel.render(cx), "home-:/code/ferry")).some((one) => called(one, "spin").length)).toBe(true);
    await settle();
    expect([panel.isHome, panel.chart.name]).toEqual([false, "Ferry planner"]);
  });

  test("stays there with the reason when it cannot be read, and another one still opens", async () => {
    const panel = await ready();
    disk["/code/ferry"].isBroken = true;
    await openCard(panel, "/code/ferry");
    expect(panel.isHome).toBe(true);
    expect(words(panel).filter((one) => one === "The chart could not be read: permission denied")).toHaveLength(1);
    expect(allIn(panel.render(cx)).some((one) => called(one, "spin").length)).toBe(false);
    await openCard(panel, "/code/tide");
    expect([panel.isHome, panel.chart.name]).toEqual([false, "Tide tables"]);
  });

  test("a chart under home that cannot be read says nothing until you open it", async () => {
    disk["/code/tide"].isBroken = true;
    const panel = await ready();
    expect(words(panel)).toContain("Your charts");
    expect(words(panel)).not.toContain("The chart could not be read: permission denied");
  });

  test("Draw that could not look first does not draw later by itself", async () => {
    const panel = await ready();
    disk["/code/harbour"].isBroken = true;
    disk["/code/harbour"].progress = { step: "stopped" };
    click(panel.render(cx), "home-draw-:/code/harbour", cx);
    await settle();
    expect(panel.isHome).toBe(true);
    disk["/code/harbour"] = {};
    await openCard(panel, "/code/harbour");
    expect([panel.isHome, started]).toEqual([false, []]);
  });

  test("follows the focused space from this space's chart, and keeps to any other", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    expect(panel.pinned).toBeNull();
    press(panel, "h");
    await openCard(panel, "/code/ferry");
    expect(panel.pinned).toMatchObject({ folder: "/code/ferry", on: null });
    press(panel, "h");
    await openCard(panel, "/code/tide");
    expect(panel.pinned).toBeNull();
    const tab = await ready(TAB);
    for (const folder of ["/code/tide", "/code/ferry", "/code/tide"]) {
      await openCard(tab, folder);
      expect(tab.pinned).toMatchObject({ folder });
      press(tab, "h");
    }
  });

  const terminalIn = (cwd) => (herdr.focused = () => ({ pane: "p1", cwd }));
  const spaceAt = (folder) => {
    herdr.spaces().find((one) => one.active).folder = folder;
  };
  const goTo = async (panel, cwd) => {
    terminalIn(cwd);
    panel.render(cx);
    await settle();
  };
  const nowOn = (panel) => [panel.isHome, panel.pinned?.folder ?? null, panel.chart?.name ?? words(panel).find((one) => /^(No chart|Drawing the chart) of/.test(one))];

  const roots = (...repos) => {
    const { exec } = herdr;
    const rootOf = (folder) => repos.find((one) => `${folder}/`.startsWith(`${one}/`));
    herdr.exec = async (command, args, options) => {
      if (args[1] === SAME_ROOT) return { code: (rootOf(args[3]) ?? args[3]) === (rootOf(args[4]) ?? args[4]) ? 0 : 1, stdout: "", stderr: "" };
      if (command !== "git") return exec(command, args, options);
      const root = rootOf(options.cwd);
      return root ? { code: 0, stdout: `${root}\n`, stderr: "" } : { code: 128, stdout: "", stderr: "fatal: not a git repository" };
    };
  };

  const held = (script) => {
    const { exec } = herdr;
    let goOn;
    const waiting = new Promise((resolve) => (goOn = resolve));
    herdr.exec = async (command, args, options) => {
      const answer = await exec(command, args, options);
      if (args[1] === script) await waiting;
      return answer;
    };
    return goOn;
  };

  describe("a project without a chart, with the terminal in a folder of it", () => {
    const inside = {
      "a folder of repositories": { folder: "/code/shop", cwd: "/code/shop/api", repos: ["/code/shop/api", "/code/shop/web"], pinned: "/code/shop" },
      "a folder without git": { folder: "/code/notes", cwd: "/code/notes/src/deep", repos: [], pinned: "/code/notes" },
      "a repository": { folder: "/code/shop", cwd: "/code/shop/src", repos: ["/code/shop"], pinned: null },
    };

    for (const [what, { folder, cwd, repos, pinned }] of Object.entries(inside)) {
      test(`Draw beside ${what} draws that one`, async () => {
        spaceAt(folder);
        terminalIn(cwd);
        roots(...repos);
        const panel = await ready();
        click(panel.render(cx), `home-draw-:${folder}`, cx);
        await settle();
        expect([started, panel.pinned?.folder ?? null]).toEqual([[folder], pinned]);
        expect(words(panel)).toContain(`Drawing the chart of ${folder.slice("/code/".length)}`);
      });

      test(`${what} opens on its own screen, and u draws that one`, async () => {
        spaceAt(folder);
        terminalIn(cwd);
        roots(...repos);
        const panel = await ready();
        await openCard(panel, folder);
        expect([panel.isHome, started, panel.pinned?.folder ?? null]).toEqual([false, [], pinned]);
        press(panel, "u");
        await settle();
        expect(started).toEqual([folder]);
      });
    }

    const clickedShop = async (from = "/code/shop/api") => {
      spaceAt("/code/shop");
      terminalIn(from);
      roots("/code/shop/api");
      const panel = await ready();
      await goTo(panel, "/code/shop/api");
      const goOn = held(SAME_ROOT);
      click(panel.render(cx), "home-draw-:/code/shop", cx);
      await settle();
      return { panel, goOn: async () => {
        goOn();
        await settle();
      } };
    };

    test("following the focused space right after the click wins", async () => {
      const { panel, goOn } = await clickedShop();
      panel.pin(null, cx);
      await goOn();
      expect([panel.pinned, started]).toEqual([null, []]);
    });

    test("another project clicked right after wins", async () => {
      const { panel, goOn } = await clickedShop();
      await openCard(panel, "/code/ferry");
      await goOn();
      expect([nowOn(panel), started]).toEqual([[false, "/code/ferry", "Ferry planner"], []]);
    });

    test("a check of its repository that fails says so and pins nothing", async () => {
      spaceAt("/code/shop");
      terminalIn("/code/shop/src");
      const panel = await ready();
      const { exec } = herdr;
      herdr.exec = async (command, args, options) => (args[1] === SAME_ROOT ? { code: 255, stdout: "", stderr: "the line was cut" } : exec(command, args, options));
      click(panel.render(cx), "home-draw-:/code/shop", cx);
      await settle();
      expect([panel.isHome, panel.pinned, started]).toEqual([true, null, []]);
      expect(panel.homeError).toContain("the line was cut");
    });

    test("going home right after wins", async () => {
      const { panel, goOn } = await clickedShop();
      panel.goHome(cx);
      await goOn();
      expect([panel.isHome, panel.pinned, started]).toEqual([true, null, []]);
    });

    for (const isBroken of [false, true]) {
      test(`the terminal going to a chart you had open right after wins${isBroken ? ", also when it can not be read" : ""}`, async () => {
        const { panel, goOn } = await clickedShop("/code/ferry");
        disk["/code/ferry"].isBroken = isBroken;
        await goTo(panel, "/code/ferry");
        await goOn();
        expect([panel.pinned, panel.chart?.name, started]).toEqual([null, "Ferry planner", []]);
      });
    }

    test("it is the one drawn when the terminal goes away right after and comes back", async () => {
      const { panel, goOn } = await clickedShop();
      await goTo(panel, "/code/ferry");
      await goOn();
      expect([panel.isHome, started]).toEqual([true, []]);
      await goTo(panel, "/code/shop/api");
      expect([panel.isHome, panel.pinned?.folder, started]).toEqual([false, "/code/shop", ["/code/shop"]]);
    });

    test("it is the one opened when the terminal goes away right after and comes back", async () => {
      spaceAt("/code/shop");
      terminalIn("/code/shop/api");
      roots("/code/shop/api");
      const panel = await ready();
      const goOn = held(SAME_ROOT);
      await openCard(panel, "/code/shop");
      await goTo(panel, "/code/ferry");
      goOn();
      await settle();
      expect(panel.isHome).toBe(true);
      await goTo(panel, "/code/shop/api");
      expect([...nowOn(panel), started]).toEqual([false, "/code/shop", "No chart of shop yet", []]);
    });

    test("it is the one drawn when you had it open before and the terminal goes away and comes back", async () => {
      disk["/code/shop"] = { progress: { step: "failed" } };
      disk["/code/shop/api"] = { progress: { step: "failed" } };
      spaceAt("/code/shop");
      terminalIn("/code/shop");
      roots("/code/shop/api");
      const panel = await ready();
      await openCard(panel, "/code/shop");
      press(panel, "h");
      const goOn = held(FIND_MAP);
      terminalIn("/code/shop/api");
      click(panel.render(cx), "home-draw-:/code/shop", cx);
      expect(panel.isHome).toBe(false);
      terminalIn("/code/ferry");
      panel.render(cx);
      goOn();
      await settle();
      expect([panel.chart.name, panel.kept()[0]?.folder, started]).toEqual(["Ferry planner", "/code/ferry", []]);
      await goTo(panel, "/code/shop/api");
      expect([panel.pinned?.folder, started]).toEqual(["/code/shop", ["/code/shop"]]);
    });

    test("it is followed when the terminal writes its accents another way", async () => {
      spaceAt("/code/caf\u00e9");
      terminalIn("/code/cafe\u0301");
      roots();
      const panel = await ready();
      await openCard(panel, "/code/caf\u00e9");
      expect([panel.isHome, panel.pinned]).toEqual([false, null]);
    });

    test("a project you opened is not picked any more once you went on with the terminal", async () => {
      disk["/code/shop"] = { chart: chartOf("Shop", 1) };
      disk["/code/shop/api"] = { chart: chartOf("Shop api", 1) };
      spaceAt("/code/shop");
      terminalIn("/code/shop/src");
      const panel = await ready();
      await openCard(panel, "/code/shop");
      press(panel, "h");
      const goOn = held(FIND_MAP);
      terminalIn("/code/shop/api");
      click(panel.render(cx), "home-:/code/shop", cx);
      expect(nowOn(panel)).toEqual([false, null, "Shop"]);
      terminalIn("/code/ferry");
      panel.render(cx);
      goOn();
      await settle();
      await goTo(panel, "/code/shop/api");
      expect(nowOn(panel)).toEqual([false, null, "Shop api"]);
    });

    test("Draw beside it draws it, also while the chart the terminal is in is being read", async () => {
      disk["/code/shop/api"] = { chart: chartOf("Shop api", 1) };
      spaceAt("/code/shop");
      terminalIn("/code/ferry");
      roots("/code/shop/api");
      const panel = await ready();
      terminalIn("/code/shop/api");
      const { show } = panel;
      let goOn;
      const waiting = new Promise((resolve) => (goOn = resolve));
      panel.show = async (...all) => {
        await waiting;
        return show.apply(panel, all);
      };
      panel.render(cx);
      await settle();
      click(panel.render(cx), "home-draw-:/code/shop", cx);
      goOn();
      await settle();
      expect([started, panel.isHome, panel.pinned?.folder]).toEqual([["/code/shop"], false, "/code/shop"]);
      expect(panel.kept().map((one) => one.folder)).not.toContain("/code/shop/api");
    });

    test("its first drawing stays in view when the terminal goes to another folder of it", async () => {
      spaceAt("/code/shop");
      terminalIn("/code/shop/api");
      roots("/code/shop/api", "/code/shop/web");
      const panel = await ready();
      click(panel.render(cx), "home-draw-:/code/shop", cx);
      await settle();
      disk["/code/shop"] = { isDrawing: true, progress: { step: "parts" } };
      await goTo(panel, "/code/shop/web");
      expect(nowOn(panel)).toEqual([false, "/code/shop", "Drawing the chart of shop"]);
    });
  });

  describe("a folder inside the chart that is drawn for the first time", () => {
    for (const isRead of [false, true]) {
      test(`opens on its drawing${isRead ? ", also with the chart around it in view" : ""}`, async () => {
        spaceAt("/code/tide/pkg");
        terminalIn(isRead ? "/code/tide/pkg/src" : "/code/ferry");
        disk["/code/tide/pkg"] = { isDrawing: true, progress: { step: "parts" } };
        const { exec } = herdr;
        herdr.exec = (command, args, options) => exec(command, args[1] === FIND_MAP && args[3] === "/code/tide/pkg/src" ? [...args.slice(0, 3), "/code/tide"] : args, options);
        const panel = await ready();
        terminalIn("/code/tide/pkg/src");
        await openCard(panel, "/code/tide/pkg");
        expect(nowOn(panel)).toEqual([false, "/code/tide/pkg", "Drawing the chart of pkg"]);
      });
    }
  });

  describe("a card of a folder inside the chart, as home did not hear of that chart yet", () => {
    const cardOf = async (cwd) => {
      spaceAt("/code/shop/src");
      terminalIn(cwd);
      roots("/code/shop");
      const panel = await ready();
      disk["/code/shop"] = { chart: chartOf("Shop", 1) };
      return { panel, one: panel.homeNow().others.find((card) => card.folder === "/code/shop/src") };
    };

    for (const cwd of ["/code/shop/src", "/code/shop/src/deep"]) {
      test(`opens the chart and keeps following, with the terminal in ${cwd}`, async () => {
        const { panel, one } = await cardOf(cwd);
        expect(one.isHere).toBe(true);
        panel.openProject(one, cx);
        await settle();
        expect(nowOn(panel)).toEqual([false, null, "Shop"]);
      });

      test(`keeps following when that chart is in view already, with the terminal in ${cwd}`, async () => {
        const { panel, one } = await cardOf(cwd);
        panel.refresh(cx);
        await settle();
        expect(panel.folder).toBe("/code/shop");
        panel.openProject(one, cx);
        await settle();
        expect(nowOn(panel)).toEqual([false, null, "Shop"]);
      });
    }
  });

  describe("with the terminal in another chart inside the project", () => {
    beforeEach(() => {
      disk["/code/tide/tools/buoys"] = { chart: chartOf("Buoys", 1) };
      terminalIn("/code/tide/tools/buoys");
    });

    test("a card opens its own chart and pins it", async () => {
      const panel = await ready();
      await openCard(panel, "/code/tide");
      expect(nowOn(panel)).toEqual([false, "/code/tide", "Tide tables"]);
      expect(panel.opening).toBeNull();
      expect(localStorage.getItem("pinned")).toContain("/code/tide");
    });

    test("it stays when the terminal moves, until you follow the focused space", async () => {
      const panel = await ready();
      await openCard(panel, "/code/tide");
      await goTo(panel, "/code/ferry");
      await goTo(panel, "/code/tide/tools/buoys");
      expect(nowOn(panel)).toEqual([false, "/code/tide", "Tide tables"]);
      panel.pin(null, cx);
      await settle();
      expect(nowOn(panel)).toEqual([false, null, "Buoys"]);
    });

    test("a click opens it at once, on the level you left", async () => {
      terminalIn("/code/tide/src");
      const panel = await ready();
      await openCard(panel, "/code/tide");
      Object.assign(panel, { focus: "api", selected: "n:api.routes" });
      press(panel, "h");
      await goTo(panel, "/code/tide/tools/buoys");
      expect(panel.chart.name).toBe("Buoys");
      click(panel.render(cx), "home-:/code/tide", cx);
      const now = () => [...nowOn(panel), panel.focus, panel.selected];
      expect(now()).toEqual([false, "/code/tide", "Tide tables", "api", "n:api.routes"]);
      await settle();
      expect(now()).toEqual([false, "/code/tide", "Tide tables", "api", "n:api.routes"]);
      expect(panel.kept().map((one) => one.folder)).not.toContain("/code/tide/tools/buoys");
    });

    test("a click before the terminal's chart is read opens it on the level you left", async () => {
      terminalIn("/code/tide/src");
      const panel = await ready();
      await openCard(panel, "/code/tide");
      panel.focus = "api";
      press(panel, "h");
      await goTo(panel, "/code/ferry");
      terminalIn("/code/tide/tools/buoys");
      click(panel.render(cx), "home-:/code/tide", cx);
      await settle();
      expect([...nowOn(panel), panel.focus]).toEqual([false, "/code/tide", "Tide tables", "api"]);
    });

    for (const cwd of ["/code/tide/tools/buoys", "/code/ferry"]) {
      test(`a click opens it as you left it here, not on another machine, with the terminal in ${cwd}`, async () => {
        terminalIn("/code/tide/src");
        const panel = await ready();
        panel.pin({ folder: "/code/tide", on: "laptop", label: "tide" }, cx);
        await settle();
        panel.focus = "site";
        panel.pin(null, cx);
        await settle();
        panel.focus = "api";
        press(panel, "h");
        await goTo(panel, cwd);
        await openCard(panel, "/code/tide");
        expect([...nowOn(panel), panel.focus, panel.chartOn]).toEqual([false, "/code/tide", "Tide tables", "api", null]);
      });

      test(`a click opens it on the level it had when you picked it before, with the terminal in ${cwd}`, async () => {
        terminalIn("/code/tide/src");
        const panel = await ready();
        await openCard(panel, "/code/tide");
        panel.focus = "site";
        press(panel, "h");
        await goTo(panel, cwd);
        await openCard(panel, "/code/tide");
        panel.focus = "api";
        press(panel, "h");
        await openCard(panel, "/code/ferry");
        press(panel, "h");
        await openCard(panel, "/code/tide");
        expect([...nowOn(panel), panel.focus]).toEqual([false, "/code/tide", "Tide tables", "api"]);
      });
    }

    test("a click opens it as you left it here, coming from the same folder on another machine", async () => {
      terminalIn("/code/tide/src");
      const panel = await ready();
      await openCard(panel, "/code/tide");
      panel.focus = "api";
      panel.pin({ folder: "/code/tide", on: "laptop", label: "tide" }, cx);
      await settle();
      panel.focus = "site";
      terminalIn("/code/tide/tools/buoys");
      panel.pin(null, cx);
      press(panel, "h");
      panel.openProject(panel.homeNow().charts.find((one) => one.isHere), cx);
      await settle();
      expect([...nowOn(panel), panel.focus, panel.chartOn]).toEqual([false, "/code/tide", "Tide tables", "api", null]);
    });

    test("a move you make while the folder of the terminal is still read stays", async () => {
      terminalIn("/code/tide/src");
      const panel = await ready();
      await openCard(panel, "/code/tide");
      panel.focus = "api";
      press(panel, "h");
      const goOn = held(FIND_MAP);
      terminalIn("/code/tide/tools/buoys");
      click(panel.render(cx), "home-:/code/tide", cx);
      await settle();
      expect(nowOn(panel)).toEqual([false, null, "Tide tables"]);
      Object.assign(panel, { focus: "site", zoom: 1.4 });
      goOn();
      await settle();
      expect([...nowOn(panel), panel.focus, panel.zoom]).toEqual([false, "/code/tide", "Tide tables", "site", 1.4]);
    });

    test("a click while the disk does not answer says so, and is over once you go home", async () => {
      terminalIn("/code/ferry");
      const panel = await ready();
      disk["/code/tide/tools/buoys"].isBroken = true;
      terminalIn("/code/tide/tools/buoys");
      await openCard(panel, "/code/tide");
      expect([panel.isHome, panel.pinned, panel.homeError]).toEqual([true, null, expect.stringContaining("permission denied")]);
      delete disk["/code/tide/tools/buoys"].isBroken;
      press(panel, "h");
      panel.refresh(cx);
      await settle();
      expect([panel.isHome, panel.pinned]).toEqual([true, null]);
      await openCard(panel, "/code/tide");
      expect(nowOn(panel)).toEqual([false, "/code/tide", "Tide tables"]);
    });

    for (const cwd of ["/code/ferry", "/code/tide/tools/buoys"]) {
      test(`a notification about it opens it on its card, coming from ${cwd}`, async () => {
        terminalIn(cwd);
        const panel = await ready();
        terminalIn("/code/tide/tools/buoys");
        panel.openGoal({ kind: "explain", folder: "/code/tide", label: "Tide tables", focus: "api", card: "n:api.routes" }, cx);
        await settle();
        expect([...nowOn(panel), panel.focus, panel.selected, panel.goal]).toEqual([false, "/code/tide", "Tide tables", "api", "n:api.routes", null]);
      });
    }

    for (const [what, repos] of [["", []], [", also in one repository", ["/code/tide"]]]) {
      test(`a click before the terminal's chart is read opens it too${what}`, async () => {
        roots(...repos);
        terminalIn("/code/ferry");
        const panel = await ready();
        terminalIn("/code/tide/tools/buoys");
        click(panel.render(cx), "home-:/code/tide", cx);
        await settle();
        expect(nowOn(panel)).toEqual([false, "/code/tide", "Tide tables"]);
        expect(localStorage.getItem("pinned")).toContain("/code/tide");
      });
    }

    test("a click just after the terminal left the project opens it, and just after it came in follows", async () => {
      for (const [from, to, pinned] of [["/code/tide/src", "/code/ferry", "/code/tide"], ["/code/ferry", "/code/tide/src", null]]) {
        terminalIn("/code/tide/src");
        const panel = await ready();
        const one = panel.homeNow().charts.find((card) => card.folder === "/code/tide");
        expect(one.isHere).toBe(true);
        await goTo(panel, from);
        terminalIn(to);
        panel.openProject(one, cx);
        await settle();
        expect(nowOn(panel)).toEqual([false, pinned, "Tide tables"]);
        panel.pin(null, cx);
      }
    });
  });

  test("a project without a chart opens on its own screen, and Draw starts the drawing", async () => {
    const panel = await ready();
    await openCard(panel, "/code/harbour");
    expect(words(panel)).toEqual(expect.arrayContaining(["No chart of harbour yet", "Draw the chart"]));
    expect(started).toEqual([]);
    press(panel, "h");
    await settle();
    click(panel.render(cx), "home-draw-:/code/harbour", cx);
    await settle();
    expect(started).toEqual(["/code/harbour"]);
    expect(words(panel)).toContain("Drawing the chart of harbour");
  });

  test("Draw draws nothing over a chart that came meanwhile", async () => {
    const panel = await ready();
    disk["/code/harbour"].chart = chartOf("Harbour", 0);
    click(panel.render(cx), "home-draw-:/code/harbour", cx);
    await settle();
    expect([started, panel.isHome, panel.chart.name]).toEqual([[], false, "Harbour"]);
  });

  test("a chosen folder opens, and is kept once it has a chart", async () => {
    const panel = await ready();
    herdr.pickFolder = async () => "/code/lighthouse";
    click(panel.render(cx), "home-choose", cx);
    await settle();
    expect([panel.isHome, panel.chart.name]).toEqual([false, "Lighthouse"]);
    const another = await ready(TAB);
    expect(cards(another)).toEqual(["Tide tables", "Ferry planner", "Lighthouse"]);
    herdr.pickFolder = async () => null;
    click(another.render(cx), "home-choose", cx);
    await settle();
    expect(another.isHome).toBe(true);
    herdr.pickFolder = async () => "/code/lighthouse";
    another.homeAt = "choose";
    press(another, "enter");
    await settle();
    expect([another.isHome, another.chart.name]).toEqual([false, "Lighthouse"]);
  });
});

describe("what home knows", () => {
  test("a drawing comes first, with how far it is, and is looked at again while it runs", async () => {
    disk["/code/ferry"] = { ...disk["/code/ferry"], isDrawing: true, progress: { step: "describe", done: 20, total: 80, kept: 20, files: 80 } };
    const panel = await ready();
    expect(cards(panel)).toEqual(["Ferry planner", "Tide tables"]);
    expect(words(panel)).toContain("Drawing, 49%");
    disk["/code/ferry"].progress.kept = 60;
    const [, tick] = ticks.find(([ms]) => ms === 5000);
    tick(cx);
    await settle();
    expect(words(panel)).toContain("Drawing, 76%");
    disk["/code/ferry"].isDrawing = false;
    tick(cx);
    await settle();
    expect(cards(panel)).toEqual(["Tide tables", "Ferry planner"]);
    const { exec } = herdr;
    let asked = 0;
    herdr.exec = (...args) => (asked += 1, exec(...args));
    tick(cx);
    await settle();
    expect(asked).toBe(0);
  });

  test("a chart is kept when it is opened, not when it only lies under home", async () => {
    const panel = await ready();
    expect(memory.has("chartroom.charts")).toBe(false);
    await openCard(panel, "/code/tide");
    expect(JSON.parse(memory.get("chartroom.charts"))).toEqual([{ folder: "/code/tide", on: null, name: "Tide tables", summary: "What Tide tables does.", files: chartFile.files.length, drawnAt: before(2) }]);
  });

  test("shows the charts it kept before the disk has answered, and drops one that is gone", async () => {
    memory.set("chartroom.charts", JSON.stringify([{ folder: "/code/lighthouse", on: null, name: "Lighthouse", summary: "", files: 3, drawnAt: before(80) }, { folder: "/code/sunk", on: null, name: "Sunk", summary: "", files: 1, drawnAt: before(1) }]));
    const panel = open();
    expect(cards(panel)).toEqual(["Sunk", "Lighthouse"]);
    await settle();
    expect(cards(panel)).toEqual(["Tide tables", "Ferry planner", "Lighthouse"]);
    expect(words(panel).filter((one) => /sunk/i.test(one))).toEqual([]);
    expect(picked(panel)).toBe("Lighthouse");
  });

  test("says it is looking before anything is known, and welcomes someone without a chart", async () => {
    disk = { "/code/tide": {}, "/code/ferry": {}, "/code/harbour": {} };
    const panel = open();
    expect(words(panel)).toEqual(expect.arrayContaining(["Your charts", "Looking for your charts…"]));
    expect(words(panel)).not.toContain("Choose a folder…");
    await settle();
    expect(words(panel)).toEqual(expect.arrayContaining(["Welcome aboard", "Your projects", "tide", "ferry", "harbour"]));
    expect(picked(panel)).toBe("tide");
  });

  test("a machine that does not answer keeps its charts on the screen and says so", async () => {
    memory.set("chartroom.charts", JSON.stringify([{ folder: "/srv/beacon", on: "gone", name: "Beacon", summary: "Blinks.", files: 9, drawnAt: before(3) }]));
    herdr.spaces().push({ id: "s4", name: "dock", folder: "/srv/dock", machine: "gone", active: false, tabs: [] });
    const panel = await ready();
    expect(cards(panel)).toEqual(["Tide tables", "Beacon", "Ferry planner"]);
    expect(words(panel)).toEqual(expect.arrayContaining(["Not reached", "gone did not answer: no route to host"]));
    expect(withId(panel.render(cx), "home-draw-gone:/srv/dock")).toBeUndefined();
  });

  test("asks a machine again only once it has answered, and only one that draws while it draws", async () => {
    disk["/code/ferry"] = { ...disk["/code/ferry"], isDrawing: true, progress: { step: "scan", done: 1, total: 2 } };
    herdr.spaces().push({ id: "s4", name: "dock", folder: "/srv/dock", machine: "slow", active: false, tabs: [] });
    const { exec } = herdr;
    const asked = [];
    let answer;
    herdr.exec = (command, args, options) => {
      if (args[1] === FIND_HOME) asked.push(options.on);
      return options?.on === "slow" ? new Promise((resolve) => (answer = () => resolve({ code: 0, stderr: "", stdout: "/srv/dock\n\nidle\n\n\n" }))) : exec(command, args, options);
    };
    const panel = await ready();
    const [, tick] = ticks.find(([ms]) => ms === 5000);
    asked.splice(0);
    for (let turn = 0; turn < 3; turn += 1) {
      tick(cx);
      await settle();
    }
    expect(asked).toEqual([null, null, null]);
    panel.goHome(cx);
    panel.goHome(cx);
    await settle();
    expect(asked.filter((on) => on === "slow")).toEqual([]);
    answer();
    await settle();
    expect(asked.filter((on) => on === "slow")).toEqual(["slow"]);
    expect(words(panel)).toContain("dock");
  });

  test("does not ask a slow machine a second time while it draws", async () => {
    memory.set("chartroom.charts", JSON.stringify([{ folder: "/srv/dock", on: "slow", name: "Dock", summary: "", files: 1, drawnAt: before(1) }]));
    const { exec } = herdr;
    let asked = 0;
    let isSlow = false;
    herdr.exec = (command, args, options) => {
      if (options?.on !== "slow" || args[1] !== FIND_HOME) return exec(command, args, options);
      asked += 1;
      return isSlow ? new Promise(() => {}) : Promise.resolve({ code: 0, stderr: "", stdout: "/srv/dock\n/srv/dock\nrunning\n{}\n\n" });
    };
    await ready();
    const [, tick] = ticks.find(([ms]) => ms === 5000);
    isSlow = true;
    asked = 0;
    for (let turn = 0; turn < 3; turn += 1) {
      tick(cx);
      await settle();
    }
    expect(asked).toBe(1);
  });

  test("looks again when another copy of the Chartroom opened or drew one", async () => {
    const panel = await ready();
    disk["/code/ferry"].chart = chartOf("Ferry planner", 1);
    memory.set("chartroom.charts", JSON.stringify([{ folder: "/code/ferry", on: null, name: "Ferry planner", summary: "", files: 1, drawnAt: before(1) }]));
    panel.render(cx);
    await settle();
    expect(cards(panel)).toEqual(["Ferry planner", "Tide tables"]);
  });

  test("survives a kept list that is not one", async () => {
    for (const broken of ['"charts"', "[null, 3, {}]"]) {
      memory.set("chartroom.charts", broken);
      expect(cards(await ready())).toEqual(["Tide tables", "Ferry planner"]);
    }
  });

  test("a drawing that stopped can go on from home", async () => {
    disk["/code/harbour"].progress = { step: "stopped", parts: [{ label: "Site", kind: "ui", files: 4, done: 1 }], kept: 1, files: 4 };
    expect(words(await ready())).toContain("Go on");
  });
});

describe("the home model", () => {
  const source = (folder, more = {}) => ({ folder, on: null, isOpenSpace: true, ...more });
  const chart = (root, hours, more = {}) => ({ root, hasChart: true, isDrawing: false, name: root, drawnAt: before(hours), ...more });
  const homeWith = (count, others = 2) => homeOf({
    sources: Array.from({ length: count + others }, (_, index) => source(`/p${index}`)),
    found: new Map(Array.from({ length: count + others }, (_, index) => [`:/p${index}`, index < count ? chart(`/p${index}`, index + 1) : { root: null, hasChart: false }])),
    here: null,
  });

  test("folders inside one project are one card, and this space is the nearest project around it", () => {
    const sources = homeSources({ kept: [], projects: [{ folder: "/a", on: null, label: "a" }, { folder: "/a/web", on: null, label: "web" }, { folder: "/a/web/deep", on: null, label: "deep" }], here: { cwd: "/a/web/deep/er", on: null }, homeFolder: "/home/me" });
    const home = homeOf({ sources, here: { cwd: "/a/web/deep/er", on: null }, found: new Map([[":/a", chart("/a", 1)], [":/a/web", chart("/a/web", 2)], [":/a/web/deep", chart("/a/web", 2)]]) });
    expect(home.charts.map((one) => [one.folder, one.isHere])).toEqual([["/a", false], ["/a/web", true]]);
  });

  test("a terminal outside every space's folder adds its own, but the home folder is no project", () => {
    const from = (cwd) => homeSources({ kept: [], projects: [{ folder: "/home/me", on: null, label: "me" }, { folder: "/home/me", on: "ship", label: "me" }], here: { cwd, on: null }, homeFolder: "/home/me" }).map((one) => `${one.on ?? ""}:${one.folder}`);
    expect(from("/work/app")).toEqual(["ship:/home/me", ":/work/app"]);
    expect(from("/home/me")).toEqual(["ship:/home/me"]);
  });

  test("a folder is one project however its accents and its last slash are written", () => {
    const [composed, decomposed] = ["/priv\u00e9/app", "/prive\u0301/app"];
    const sources = homeSources({ kept: [{ folder: composed, on: null, name: "App", drawnAt: before(1) }], projects: [{ folder: decomposed, on: null, label: "app" }, { folder: `${composed}/`, on: null, label: "app" }], here: { cwd: `${decomposed}/src`, on: null }, homeFolder: "/home/me" });
    expect(sources.length).toBe(1);
    expect(homeOf({ sources, found: new Map(), here: { cwd: `${decomposed}/src`, on: null } }).charts.map((one) => one.isHere)).toEqual([true]);
  });

  test("two charts with one name show their folders", () => {
    const home = homeOf({ sources: [source("/a"), source("/b"), source("/c")], here: null, found: new Map([[":/a", chart("/a", 1, { name: "App" })], [":/b", chart("/b", 2, { name: "App" })], [":/c", chart("/c", 3)]]) });
    expect(home.charts.map((one) => one.isTwin)).toEqual([true, true, false]);
  });

  test("the arrows walk the cards as they stand, then the list under them", () => {
    const home = homeWith(5);
    const walk = (at, ...keys) => keys.reduce((now, key) => movedAt(home, now, key, 3), at);
    expect(walk(":/p0", "right", "down")).toBe(":/p4");
    expect(walk(":/p2", "down")).toBe(":/p4");
    expect(walk(":/p3", "down")).toBe(":/p5");
    expect(walk(":/p5", "up")).toBe(":/p3");
    expect(walk(":/p4", "up")).toBe(":/p1");
    expect(walk(":/p1", "up")).toBe(":/p1");
    expect(walk(":/p5", "down", "down", "down")).toBe("choose");
    expect(walk(":/p0", "left")).toBe(":/p0");
    const bare = homeWith(0);
    expect([movedAt(bare, ":/p0", "up", 3), movedAt(bare, ":/p0", "down", 3)]).toEqual([":/p0", ":/p1"]);
  });

  test("the picked one is scrolled to by the row it stands in", async () => {
    const panel = await ready();
    const rowsWith = (at) => {
      panel.homeAt = at;
      const rows = withId(panel.render(cx), "home").kids;
      return rows.findIndex((row) => withId(row, at === "choose" ? "home-choose" : `home-${at}`));
    };
    const now = panel.homeNow();
    for (const at of [":/code/harbour", "choose"]) expect(rowOf(now, at, 3)).toBe(rowsWith(at));
    expect(rowOf(now, ":/code/tide", 3)).toBe(0);
    const scrolled = [];
    panel.homeScroll.scroll_to_item = (row) => scrolled.push(row);
    panel.homeAt = ":/code/ferry";
    press(panel, "down");
    expect(scrolled).toEqual([rowsWith(":/code/harbour")]);
    panel.resized({ width: 460, height: 700 }, cx);
    for (const at of [":/code/ferry", ":/code/harbour", "choose"]) expect(rowOf(now, at, 1)).toBe(rowsWith(at));
    disk = {};
    const bare = await ready();
    bare.homeAt = ":/code/ferry";
    expect(rowOf(bare.homeNow(), ":/code/ferry", 3)).toBe(withId(bare.render(cx), "home").kids.findIndex((row) => withId(row, "home-:/code/ferry")));
  });

  test("keeps the latest thirty, the one opened last first, and writes nothing for the same one", () => {
    const one = (index) => ({ folder: `/p${index}`, on: null, name: "x", summary: "", files: 1, drawnAt: null });
    const kept = Array.from({ length: 30 }, (_, index) => one(index));
    expect(withOpened(kept, { ...one(0) })).toBe(kept);
    expect(withOpened(kept, one(7)).map((each) => each.folder).slice(0, 3)).toEqual(["/p7", "/p0", "/p1"]);
    expect(withOpened(kept, one(99)).length).toBe(30);
    expect(withOpened(kept, { ...one(0), drawnAt: "later" })[0].drawnAt).toBe("later");
  });

  test("says when in words", () => {
    const said = (hours) => agoWords(before(hours), NOW);
    expect([said(0), said(0.5), said(3), said(13), said(36), said(37), said(24 * 5), said(24 * 11), said(24 * 400), agoWords(null, NOW)]).toEqual(["just now", "30 min ago", "3 h ago", "yesterday", "yesterday", "2 days ago", "5 days ago", "12 Dec", "18 Nov 2025", ""]);
  });

  test("cuts a long summary at a sentence, else at a word, by the lines it takes", () => {
    expect(shortened("Short.", 10, 3)).toBe("Short.");
    expect(shortened("Shows the tides. Warns the harbour by mail.", 10, 3)).toBe("Shows the tides.");
    expect(shortened("Shows the tides. Warns the harbour.", 17, 1)).toBe("Shows the tides.");
    expect(shortened("Shows the tides of every port, and warns", 16, 2)).toBe("Shows the tides of every port…");
    expect(shortened("one two six ten", 7, 2)).toBe("one two six ten");
    expect(shortened("one two six ten more", 7, 2)).toBe("one two six…");
    expect(shortened("a harbourmaster b c d", 8, 3)).toBe("a harbourmaster b…");
    expect(shortened("x".repeat(50), 10, 2)).toBe(`${"x".repeat(19)}…`);
  });

  test("a summary has the height of its own lines, and only the room under it grows", async () => {
    const panel = await ready();
    const summaryOf = (width) => {
      panel.resized({ width, height: 700 }, cx);
      const card = withId(panel.render(cx), "home-:/code/tide");
      const summary = allIn(card).find((one) => one.kids.includes("What Tide tables does."));
      return { summary, growing: card.kids.filter((one) => called(one, "flex_1").length) };
    };
    for (const width of [560, 900, 1600]) {
      const { summary, growing } = summaryOf(width);
      expect([called(summary, "flex_1").length, called(summary, "flex_none").length, growing.length]).toEqual([0, 1, 1]);
      const [[line], [most]] = [called(summary, "line_height")[0], called(summary, "max_h")[0]];
      expect(most % parseFloat(line)).toBe(0);
    }
  });
});

describe("the picked card after an update", () => {
  const updated = async (panel, change) => {
    const chart = JSON.parse(disk["/code/tide"].chart);
    change(chart);
    disk["/code/tide"].chart = JSON.stringify(chart);
    panel.refresh(cx);
    await settle();
    panel.render(cx);
    await settle();
  };
  const PORTS = "f:api/src/routes/ports.ts";
  const pickedIn = async () => {
    const { panel } = await laidOut();
    panel.jumpTo({ focus: "api.routes", ref: PORTS }, cx);
    await settle();
    expect([panel.focus, panel.selected]).toEqual(["api.routes", PORTS]);
    return panel;
  };

  test("is no longer picked when it is gone or in another part, so a question and the impact are not about it", async () => {
    const changes = [
      (chart) => (chart.files = chart.files.filter((file) => `f:${file.p}` !== PORTS)),
      (chart) => (chart.files.find((file) => `f:${file.p}` === PORTS).n = "api.store"),
    ];
    for (const change of changes) {
      const panel = await pickedIn();
      await updated(panel, change);
      expect([panel.focus, panel.selected]).toEqual(["api.routes", null]);
      press(panel, "i");
      expect([panel.statusNote, panel.liveImpact()]).toEqual(["Pick a card first: i lights what depends on it", null]);
      disk["/code/tide"].chart = chartOf("Tide tables", 2);
    }
  });

  test("is no longer picked when its whole part is gone, and the top level shows", async () => {
    const panel = await pickedIn();
    await updated(panel, (chart) => {
      chart.nodes = chart.nodes.filter((node) => node.id !== "api.routes");
      chart.files = chart.files.filter((file) => file.n !== "api.routes");
    });
    expect([panel.focus, panel.selected]).toEqual([null, null]);
  });

  test("stays picked when it is still there", async () => {
    const panel = await pickedIn();
    await updated(panel, (chart) => (chart.files.find((file) => `f:${file.p}` === PORTS).d = "Lists the ports, by name."));
    expect([panel.focus, panel.selected]).toEqual(["api.routes", PORTS]);
  });
});

describe("drawing a folder without git", () => {
  const drawIn = async (top) => {
    disk["/home/me/shop"] = {};
    herdr.spaces()[0].folder = "/home/me/shop";
    const { exec } = herdr;
    herdr.exec = async (command, args, options) => (command === "git" ? { code: top ? 0 : 128, stdout: top ? `${top}\n` : "", stderr: "" } : exec(command, args, options));
    const panel = await ready();
    panel.isHome = false;
    panel.render(cx);
    await settle();
    panel.draw(cx);
    await settle();
    return started;
  };

  test("draws the folder that was picked when the repository around it is the home folder", async () => {
    expect(await drawIn("/home/me")).toEqual(["/home/me/shop"]);
  });

  test("draws the top of any other repository around it, and the folder itself without one", async () => {
    expect(await drawIn("/home/me/shop-all")).toEqual(["/home/me/shop-all"]);
    started.length = 0;
    expect(await drawIn(null)).toEqual(["/home/me/shop"]);
  });
});

describe("the levels laid out ahead", () => {
  const LINUX_ARG = 128 * 1024;
  const PARTS = 9;
  const bytesOf = (text) => Buffer.byteLength(text);
  let calls;
  // Gives each part its files, one in a row to the next, and each file a long path.
  const chartWith = (files, folder = "a-long-folder-name") => {
    const nodes = Array.from({ length: PARTS }, (_, part) => ({ id: `p${part}`, parent: null, label: `Part ${part}` }));
    const all = nodes.flatMap(({ id }, part) => Array.from({ length: files }, (_, at) => ({ p: `src/part-${part}/${`${folder}/`.repeat(6)}file-${at}.ts`, n: id, name: `File ${at}`, d: "" })));
    const links = all.slice(1).map((file, at) => ({ a: `f:${all[at].p}`, b: `f:${file.p}`, k: "import", w: 1, labels: [] }));
    disk["/code/tide"].chart = JSON.stringify({ schema: "chartroom/chart@1", project: { name: "Tide tables", summary: "" }, meta: { generatedAt: before(2), repos: [] }, nodes, files: all, routes: [], links });
  };
  const layWith = (answer) => {
    calls = [];
    const { exec } = herdr;
    herdr.exec = async (command, args, options) => {
      if (command !== "bun") return exec(command, args, options);
      const [, ...texts] = args;
      const { levels } = JSON.parse(texts.join(""));
      calls.push({ args: texts, keys: levels.map((one) => one.key) });
      if (texts.some((text) => bytesOf(text) >= LINUX_ARG)) throw new Error("Argument list too long (os error 7)");
      return answer(levels);
    };
  };
  const elk = (levels) => ({ code: 0, stdout: JSON.stringify(inColumn({ levels })), stderr: "" });
  const opened = async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    await drawn(panel);
    return panel;
  };
  const drawn = async (panel) => {
    for (let turn = 0; turn < 4; turn += 1) {
      panel.render(cx);
      await settle();
    }
  };
  const partsOpen = async (panel) => {
    const notes = [];
    for (let part = 0; part < PARTS; part += 1) {
      panel.showLevel(`p${part}`, null, cx);
      await drawn(panel);
      notes.push(panel.view(null).note || (panel.view(null).laid?.lines ? "by ELK" : "not yet"));
    }
    return [...new Set(notes)];
  };

  test("go to ELK in calls that stay under its limit, so a part that fits opens laid out by it", async () => {
    chartWith(90);
    layWith(elk);
    const panel = await opened();
    const sizes = calls.map(({ args }) => bytesOf(args.join("")));
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeGreaterThan(400 * 1024);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(400 * 1024);
    for (let part = 0; part < PARTS; part += 1) {
      panel.showLevel(`p${part}`, null, cx);
      expect([part, panel.view(null).note, Boolean(panel.view(null).laid?.lines)]).toEqual([part, "", true]);
    }
  });

  for (const [name, folder] of [["English", "a-long-folder-name"], ["Japanese", "港の船と潮の時刻表の画面"], ["emoji", "🚢⚓🌊🧭🗺️"]]) {
    test(`never take an argument Linux refuses, with folders in ${name}, one level alone in them too`, async () => {
      chartWith(240, folder);
      layWith(elk);
      expect(await partsOpen(await opened())).toEqual(["by ELK"]);
      expect(Math.max(...calls.map(({ args }) => args.length))).toBeGreaterThan(1);
      for (const { args } of calls) for (const text of args) expect(Buffer.from(text).toString()).toBe(text);
    });
  }

  for (const [name, answer] of [
    ["the call ends early", () => ({ code: 1, stdout: "", stderr: "out of memory" })],
    ["ELK cannot do them", (levels) => ({ code: 0, stdout: JSON.stringify({ layouts: Object.fromEntries(levels.map(({ key }) => [key, { error: "too much" }])) }), stderr: "" })],
  ]) {
    test(`are each tried once more by themselves when they are opened, after ${name}`, async () => {
      chartWith(20);
      layWith((levels) => (levels.length > 1 ? answer(levels) : elk(levels)));
      const panel = await opened();
      expect(await partsOpen(panel)).toEqual(["by ELK"]);
      expect(calls.filter(({ keys }) => keys.length > 1)).toHaveLength(1);
      expect(calls.filter(({ keys }) => keys.length === 1)).toHaveLength(PARTS + 1);
    });

    test(`say why when they fail alone too, after ${name}, and are not asked for again`, async () => {
      chartWith(20);
      layWith((levels) => (levels.some(({ key }) => /:p\d/.test(key)) ? answer(levels) : elk(levels)));
      const panel = await opened();
      const words = answer([{ key: "a" }]).stderr || "too much";
      expect(await partsOpen(panel)).toEqual([`Laid out plainly: ${words}`]);
      const count = calls.length;
      expect(await partsOpen(panel)).toEqual([`Laid out plainly: ${words}`]);
      expect(calls).toHaveLength(count);
    });
  }
});

describe("a project left while its level is laid out", () => {
  let answers;
  const answerElk = async () => {
    answers.splice(0).forEach((answer) => answer());
    await settle();
  };
  const goTo = async (panel, id) => {
    for (const space of herdr.spaces()) space.active = space.id === id;
    panel.render(cx);
    await settle();
    panel.render(cx);
    await settle();
  };
  const leftWhileLaidOut = async (id) => {
    const { exec } = herdr;
    answers = [];
    herdr.exec = (command, args, options) => {
      if (command !== "bun") return exec(command, args, options);
      return new Promise((resolve) => answers.push(() => resolve({ code: 0, stdout: JSON.stringify(inColumn(JSON.parse(args[1]))), stderr: "" })));
    };
    const panel = await ready();
    await openCard(panel, "/code/tide");
    panel.render(cx);
    await settle();
    expect([panel.chart.name, answers.length]).toEqual(["Tide tables", 1]);
    await goTo(panel, id);
    return panel;
  };
  const isLaidOut = (panel) => [panel.chart.name, panel.view(null).note, Boolean(withId(panel.render(cx), "save-picture"))];

  test("has it laid out by ELK when you come back from a folder without a chart", async () => {
    const panel = await leftWhileLaidOut("s3");
    expect(panel.chart).toBeNull();
    await answerElk();
    expect(answers).toEqual([]);
    await goTo(panel, "s1");
    expect(isLaidOut(panel)).toEqual(["Tide tables", "", true]);
  });

  test("has it laid out by ELK when you come back from another chart", async () => {
    const panel = await leftWhileLaidOut("s2");
    expect(panel.chart.name).toBe("Ferry planner");
    await answerElk();
    expect(isLaidOut(panel)).toEqual(["Ferry planner", "", true]);
    await goTo(panel, "s1");
    await answerElk();
    expect(isLaidOut(panel)).toEqual(["Tide tables", "", true]);
  });

  test("has it laid out by ELK when that answers just before the other chart is there", async () => {
    const panel = await leftWhileLaidOut("s1");
    for (const space of herdr.spaces()) space.active = space.id === "s2";
    panel.render(cx);
    for (let turn = 0; turn < 200 && panel.chart; turn += 1) await Promise.resolve();
    expect([panel.folder, panel.chart]).toEqual(["/code/ferry", null]);
    await answerElk();
    await answerElk();
    await goTo(panel, "s1");
    await answerElk();
    expect(isLaidOut(panel)).toEqual(["Tide tables", "", true]);
  });
});

describe("a machine that does not answer", () => {
  let answer;
  const hangOn = (script) => {
    const { exec } = herdr;
    herdr.exec = (command, args, options) => (options?.on === "laptop" && args[1] === script ? new Promise((resolve) => (answer = resolve)) : exec(command, args, options));
  };
  const go = async (panel, folder, on) => {
    panel.pin({ folder, on, label: folder }, cx);
    await settle();
    panel.render(cx);
    await settle();
  };

  test("holds up no chart of this computer, and what it answers later is dropped", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    hangOn(FIND_MAP);
    await go(panel, "/code/lighthouse", "laptop");
    expect(panel.isReading).toBe(true);
    await go(panel, "/code/ferry", null);
    expect([panel.chart.name, panel.folder, panel.isReading]).toEqual(["Ferry planner", "/code/ferry", false]);
    const { chart } = disk["/code/lighthouse"];
    answer({ code: 0, stderr: "", stdout: ["/code/lighthouse", "idle", "", "", `chartroom ${chart.length}:1`, chart].join("\n") });
    await settle();
    expect([panel.chart.name, panel.folder]).toEqual(["Ferry planner", "/code/ferry"]);
  });

  test("holds up no click on a card of this computer after one on its own", async () => {
    memory.set("chartroom.charts", JSON.stringify([{ folder: "/srv/beacon", on: "laptop", name: "Beacon", summary: "", files: 9, drawnAt: before(3) }]));
    disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
    hangOn(FIND_MAP);
    const panel = await ready();
    click(panel.render(cx), "home-laptop:/srv/beacon", cx);
    await settle();
    expect(panel.isHome).toBe(true);
    await openCard(panel, "/code/ferry");
    expect([panel.isHome, panel.chart.name]).toEqual([false, "Ferry planner"]);
  });

  test("is read again when you come back to it while it still has not answered", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    hangOn(FIND_MAP);
    await go(panel, "/code/lighthouse", "laptop");
    await go(panel, "/code/ferry", null);
    await go(panel, "/code/lighthouse", "laptop");
    expect(panel.isReading).toBe(true);
    const { chart } = disk["/code/lighthouse"];
    const found = { code: 0, stderr: "", stdout: ["/code/lighthouse", "idle", "", "", `chartroom ${chart.length}:1`, chart].join("\n") };
    answer(found);
    await settle();
    answer(found);
    await settle();
    expect([panel.chart.name, panel.chartOn, panel.isReading]).toEqual(["Lighthouse", "laptop", false]);
  });

  test("leaves the projects of this computer and Choose a folder… on home", async () => {
    disk = { "/code/tide": {}, "/code/ferry": {}, "/code/harbour": {} };
    herdr.spaces().push({ id: "s4", name: "dock", folder: "/srv/dock", machine: "laptop", active: false, tabs: [] });
    hangOn(FIND_HOME);
    const panel = await ready();
    expect(words(panel)).toEqual(expect.arrayContaining(["Looking for your charts…", "tide", "ferry", "harbour", "Choose a folder…"]));
    expect(words(panel)).not.toContain("dock");
  });
});

describe("a card whose machine takes its time", () => {
  test("keeps the spinner while it opens, also when you press an arrow key", async () => {
    herdr.spaces().push({ id: "s4", name: "dock", folder: "/srv/dock", machine: "slow", active: false, tabs: [{ id: "s4-terminal", active: true }] });
    disk["/srv/dock"] = { chart: chartOf("Dock", 4) };
    const { exec } = herdr;
    let answer;
    const waiting = new Promise((resolve) => (answer = resolve));
    herdr.exec = async (command, args, options) => {
      if (args[1] === FIND_MAP && options?.on === "slow") await waiting;
      return exec(command, args, options);
    };
    const panel = await ready();
    const spinning = () => allIn(panel.render(cx)).filter((one) => called(one, "id")[0]?.[0]?.startsWith("home-") && called(one, "border_1").length && allIn(one).some((part) => called(part, "spin").length)).map((one) => wordsIn(one)[0]);
    click(panel.render(cx), "home-slow:/srv/dock", cx);
    await settle();
    expect([picked(panel), spinning()]).toEqual(["Dock", ["Dock"]]);
    press(panel, "left");
    expect(picked(panel)).not.toBe("Dock");
    expect(spinning()).toEqual(["Dock"]);
    answer();
    await settle();
    expect([panel.isHome, panel.chart.name]).toEqual([false, "Dock"]);
    press(panel, "h");
    await settle();
    expect(spinning()).toEqual([]);
  });
});

describe("a card of a machine that fell asleep", () => {
  let isAsleep;
  let answer;
  beforeEach(() => {
    [isAsleep, answer] = [false, () => Promise.reject(new Error("no route to laptop"))];
    const { exec } = herdr;
    herdr.exec = (command, args, options) => (options?.on === "laptop" && isAsleep ? answer() : exec(command, args, options));
  });
  const laptopAt = (folder) => herdr.spaces().push({ id: "s4", name: "laptop", folder, machine: "laptop", active: false, tabs: [{ id: "s4-terminal", active: true }] });
  const goTo = async (panel, id) => {
    for (const space of herdr.spaces()) space.active = space.id === id;
    for (let turn = 0; turn < 2; turn += 1) {
      panel.render(cx);
      await settle();
    }
  };
  const goHome = async (panel) => {
    press(panel, "h");
    await settle();
  };
  const clickOn = async (panel, id) => {
    click(panel.render(cx), id, cx);
    await settle();
  };
  const listed = (panel) => panel.homeNow().charts.map((one) => [one.on, one.folder, one.label]).filter(([on]) => on);

  test("opens its project as you left it, with the reason above it, and home lists only what is there", async () => {
    disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
    laptopAt("/srv/beacon");
    const panel = await ready();
    await clickOn(panel, "home-laptop:/srv/beacon");
    panel.showLevel("api", null, cx);
    await settle();
    panel.pin(null, cx);
    await goTo(panel, "s1");
    expect(panel.chart.name).toBe("Tide tables");
    isAsleep = true;
    await goTo(panel, "s4");
    await goHome(panel);
    await clickOn(panel, "home-laptop:/srv/beacon");
    expect([panel.isHome, panel.chart.name, panel.chartOn, panel.focus, panel.error]).toEqual([false, "Beacon", "laptop", "api", "The chart could not be read: no route to laptop"]);
    expect(words(panel)).toContain("The chart could not be read: no route to laptop");
    await goHome(panel);
    expect(listed(panel)).toEqual([["laptop", "/srv/beacon", "Beacon"]]);
    await clickOn(panel, "home-:/code/tide");
    expect([panel.isHome, panel.chart.name, panel.chartOn, panel.error]).toEqual([false, "Tide tables", null, ""]);
  });

  for (const [name, silent] of [["does not answer", false], ["says nothing at all", true]]) {
    test(`leaves home as it is while a machine with the same folder ${name}`, async () => {
      laptopAt("/code/tide");
      memory.set("chartroom.charts", JSON.stringify([{ folder: "/code/tide", on: "laptop", name: "Tide on the laptop", summary: "", files: 9, drawnAt: before(3) }]));
      isAsleep = true;
      if (silent) answer = () => new Promise(() => {});
      const panel = await ready();
      await openCard(panel, "/code/tide");
      for (const id of ["s4", "s1", "s4"]) {
        await goTo(panel, id);
        await goHome(panel);
        await clickOn(panel, "home-laptop:/code/tide");
        expect([id, panel.isHome, panel.homeError]).toEqual([id, true, silent ? "" : "The chart could not be read: no route to laptop"]);
        expect(listed(panel)).toEqual([["laptop", "/code/tide", "Tide on the laptop"]]);
        await clickOn(panel, "home-:/code/tide");
        expect([id, panel.isHome, panel.chart.name, panel.chartOn]).toEqual([id, false, "Tide tables", null]);
      }
    });
  }

  test("keeps a chart that stays in view under the machine it came from", async () => {
    laptopAt("/srv/dock");
    const panel = await ready();
    await openCard(panel, "/code/tide");
    isAsleep = true;
    await goTo(panel, "s4");
    panel.keep();
    expect(JSON.parse(memory.get("chartroom.charts")).map((one) => [one.on, one.folder])).toEqual([[null, "/code/tide"]]);
  });
});

describe("the full-size tab", () => {
  const withTab = (space, id = "ours") => {
    herdr.spaces().find((one) => one.id === space).tabs.push({ id, active: false });
    herdr.panes = () => [{ mod: "chartroom", tab: id }];
  };
  const heard = async (tab, props) => {
    herdr.props = () => props;
    tab.render(cx);
    await settle();
    tab.render(cx);
    await settle();
  };

  test("of a project in another space is made once, and used again after that", async () => {
    const panel = await ready();
    await openCard(panel, "/code/ferry");
    press(panel, "f");
    expect(ran.map(([name, args]) => [name, args.space])).toEqual([["tab.new", "s2"]]);
    withTab("s2");
    ran.length = 0;
    for (const _press of [1, 2]) press(panel, "f");
    expect(ran).toEqual([["space.select", { id: "s2" }], ["tab.select", { id: "ours" }], ["space.select", { id: "s2" }], ["tab.select", { id: "ours" }]]);
  });

  describe("of a project whose space is on a folder inside it", () => {
    const spaceOn = (folder, machine = null) => herdr.spaces().push({ id: folder, name: folder, folder, machine, active: false, tabs: [{ id: `${folder}-terminal`, active: true }] });
    const inFerry = async () => {
      memory.set("chartroom.charts", JSON.stringify([{ folder: "/code/tide", on: null, name: "Tide tables", summary: "", files: 9, drawnAt: before(2) }]));
      herdr.spaces().shift();
      for (const space of herdr.spaces()) space.active = space.id === "s2";
      const panel = await ready();
      await openCard(panel, "/code/tide");
      expect(panel.chart.name).toBe("Tide tables");
      return panel;
    };
    const pressed = (panel) => {
      ran.length = 0;
      press(panel, "f");
      return ran.map(([name, args]) => [name, args.space ?? args.id]);
    };

    test("is made there once, and used again after that", async () => {
      spaceOn("/code/tide/apps/web");
      const panel = await inFerry();
      expect(pressed(panel)).toEqual([["tab.new", "/code/tide/apps/web"]]);
      expect(ran[0][1].props.project).toMatchObject({ folder: "/code/tide", on: null });
      withTab("/code/tide/apps/web");
      expect(pressed(panel)).toEqual([["space.select", "/code/tide/apps/web"], ["tab.select", "ours"]]);
    });

    test("is made in the space on the folder of the project itself when there is one, unless another has it", async () => {
      for (const folder of ["/code/tide/apps/web", "/code/tide", "/code/tide/apps/api"]) spaceOn(folder);
      const panel = await inFerry();
      expect(pressed(panel)).toEqual([["tab.new", "/code/tide"]]);
      withTab("/code/tide/apps/api");
      expect(pressed(panel)).toEqual([["space.select", "/code/tide/apps/api"], ["tab.select", "ours"]]);
    });

    test("is not that of another chart inside it, of another machine or of a folder that only starts the same", async () => {
      disk["/code/tide/apps/web"] = { chart: chartOf("Web app", 1) };
      spaceOn("/code/tide/apps/web");
      spaceOn("/code/tide/apps/api", "laptop");
      spaceOn("/code/tide-old");
      const panel = await inFerry();
      expect(pressed(panel)).toEqual([["tab.new", "s2"]]);
    });
  });

  test("that is open on another chart shows the chart, the level and the card of the side panel", async () => {
    const tab = await ready({ ...TAB, isDirect: true });
    expect([tab.isHome, tab.chart.name]).toEqual([false, "Tide tables"]);
    const panel = await ready();
    withTab("s1");
    await openCard(panel, "/code/ferry");
    Object.assign(panel, { focus: "api", selected: "n:api.routes" });
    setSystemTime(NOW + 1000);
    press(panel, "f");
    expect(ran.at(-1)).toEqual(["tab.select", { id: "ours" }]);
    tab.detailsFolded = true;
    await heard(tab, TAB);
    expect([tab.isHome, tab.chart.name, tab.focus, tab.selected, tab.detailsFolded]).toEqual([false, "Ferry planner", "api", "n:api.routes", true]);
  });

  test("that is on the same chart already goes to the level of the side panel, with a way back", async () => {
    const tab = await ready({ ...TAB, isDirect: true });
    tab.render(cx);
    const panel = await ready();
    withTab("s1");
    await openCard(panel, "/code/tide");
    panel.focus = "site";
    setSystemTime(NOW + 1000);
    press(panel, "f");
    await heard(tab, TAB);
    expect([tab.chart.name, tab.focus, tab.canTravel(-1)]).toEqual(["Tide tables", "site", true]);
  });

  describe("that was home before", () => {
    const at = (tab) => [tab.isHome, tab.chart.name, tab.focus, tab.selected];
    const goTo = async (tab, focus, card = null) => {
      tab.showLevel(focus, card, cx);
      await settle();
    };
    const homeAndOn = async () => {
      const tab = await ready({ ...TAB, isDirect: true });
      await goTo(tab, "api");
      press(tab, "h");
      await settle();
      await openCard(tab, "/code/tide");
      expect(at(tab)).toEqual([false, "Tide tables", "api", null]);
      await goTo(tab, "site", "n:site.pages");
      return tab;
    };

    test("stays on its level and card for a message about its chart", async () => {
      const tab = await homeAndOn();
      tab.openGoal({ kind: "chart", folder: "/code/tide", label: "Tide tables", focus: null, card: null }, cx);
      expect(at(tab)).toEqual([false, "Tide tables", "site", "n:site.pages"]);
      await heard(tab, TAB);
      expect(at(tab)).toEqual([false, "Tide tables", "site", "n:site.pages"]);
    });

    test("stays there for a message that its chart is up to date, and never shows the old one", async () => {
      const tab = await homeAndOn();
      disk["/code/tide"].chart = chartOf("Tide tables, updated", 0);
      tab.refresh(cx);
      await settle();
      tab.openGoal({ kind: "chart", folder: "/code/tide", label: "Tide tables, updated", focus: null, card: null }, cx);
      expect(at(tab)).toEqual([false, "Tide tables, updated", "site", "n:site.pages"]);
      await heard(tab, TAB);
      expect(at(tab)).toEqual([false, "Tide tables, updated", "site", "n:site.pages"]);
    });

    test("goes to the level of the side panel for f, and back with b to the one it was on", async () => {
      const tab = await homeAndOn();
      const panel = await ready();
      withTab("s1");
      await openCard(panel, "/code/tide");
      Object.assign(panel, { focus: null, selected: "n:api" });
      setSystemTime(NOW + 1000);
      press(panel, "f");
      await heard(tab, TAB);
      expect(at(tab)).toEqual([false, "Tide tables", null, "n:api"]);
      press(tab, "b");
      await settle();
      expect(at(tab)).toEqual([false, "Tide tables", "site", "n:site.pages"]);
    });

    test("still goes from home to the level it was on last", async () => {
      const tab = await homeAndOn();
      press(tab, "h");
      await settle();
      await openCard(tab, "/code/tide");
      expect(at(tab)).toEqual([false, "Tide tables", "site", "n:site.pages"]);
    });
  });

  const buttonIn = () => {
    const button = new Chartroom();
    herdr.props = () => ({ button: true });
    button.init({}, cx);
    const tipOf = () => called(withId(button.render(cx), "chartroom-button"), "tooltip")[0][0];
    const show = (id) => {
      for (const tab of herdr.spaces()[0].tabs) tab.active = tab.id === id;
    };
    return { button, tipOf, show };
  };

  test("leads back to the tab you came from, also when it was not the button that opened it", () => {
    withTab("s1");
    herdr.spaces()[0].tabs.push({ id: "second", active: false });
    const { button, tipOf, show } = buttonIn();
    show("second");
    expect(tipOf()).toStartWith("Chartroom, full size");
    show("ours");
    expect(tipOf()).toBe("Back to the tab before (⌥⌘F)");
    click(button.render(cx), "chartroom-button", cx);
    expect(ran).toEqual([["tab.select", { id: "second" }]]);
  });

  test("promises no way back when there is none", () => {
    withTab("s1");
    const { button, tipOf, show } = buttonIn();
    show("ours");
    expect(tipOf()).toBe("Chartroom, full size");
    click(button.render(cx), "chartroom-button", cx);
    show("s1-terminal");
    tipOf();
    herdr.spaces()[0].tabs.splice(0, 1);
    show("ours");
    expect([tipOf(), ran]).toEqual(["Chartroom, full size", []]);
  });
});

describe("a chart in view with the terminal on a machine that does not answer", () => {
  let asked;
  let said;
  beforeEach(() => {
    [asked, said] = [[], []];
    herdr.spaces().push({ id: "s4", name: "dock", folder: "/srv/dock", machine: "gone", active: false, tabs: [{ id: "s4-terminal", active: true }] });
    herdr.notify = (message) => void said.push(message);
    const { exec } = herdr;
    herdr.exec = async (command, args, options) => {
      asked.push({ script: args[1], args: args.slice(3), on: options?.on ?? null });
      if (args[1] === FIND_EDITOR && options?.on !== "gone") return { code: 0, stdout: "chartroom:visual\nnvim\nchartroom:editor\nchartroom:end\n", stderr: "" };
      if (args[1] === STOP_DRAW && options?.on !== "gone") {
        const { isDrawing: wasDrawing, progress } = disk[args[3]];
        Object.assign(disk[args[3]], { isDrawing: false, progress: { ...progress, step: "stopped" } });
        return wasDrawing ? { code: 0, stdout: "", stderr: "" } : { code: 1, stdout: "", stderr: "no drawing runs there\n" };
      }
      return exec(command, args, options);
    };
  });
  const askedFor = (wanted) => asked.filter(({ script }) => script === wanted).map(({ args, on }) => [args[0], on]);
  const drawn = async (panel) => {
    for (let turn = 0; turn < 2; turn += 1) {
      panel.render(cx);
      await settle();
    }
  };
  const goTo = async (panel, id) => {
    for (const space of herdr.spaces()) space.active = space.id === id;
    await drawn(panel);
  };
  const left = async ({ focus = "api" } = {}) => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    if (focus) panel.showLevel(focus, null, cx);
    await settle();
    await goTo(panel, "s4");
    expect([panel.chart?.name, panel.chartOn, panel.place.on, panel.error]).toEqual(["Tide tables", null, "gone", "The chart could not be read: no route to host"]);
    asked.length = 0;
    return panel;
  };
  const TIDE = { folder: "/code/tide", on: null, label: "Tide tables" };

  test("opens full size with f, in the space of its own project", async () => {
    const panel = await left();
    press(panel, "f");
    expect(ran).toEqual([["tab.new", { space: "s1", name: "Chartroom", mod: "chartroom", props: { tab: true, space: "s1", isDirect: true, project: TIDE, focus: "api", selected: null } }]]);
    const tab = await ready(ran[0][1].props);
    await drawn(tab);
    expect([tab.isHome, tab.chart?.name, tab.focus, tab.error]).toEqual([false, "Tide tables", "api", ""]);
  });

  for (const [name, id] of [["the space of the terminal", "s4"], ["the space of its project", "s1"]]) {
    test(`goes with f to the level of the side panel in the tab that is open in ${name}`, async () => {
      const props = { tab: true, space: id, isDirect: true, project: TIDE };
      const tab = await ready(props);
      await drawn(tab);
      const panel = await left();
      herdr.spaces().find((space) => space.id === id).tabs.push({ id: "ours", active: false });
      herdr.panes = () => [{ mod: "chartroom", tab: "ours" }];
      setSystemTime(NOW + 1000);
      press(panel, "f");
      expect(ran.at(-1)).toEqual(["tab.select", { id: "ours" }]);
      herdr.props = () => props;
      await drawn(tab);
      expect([tab.isHome, tab.chart?.name, tab.pinned.on, tab.focus, tab.error]).toEqual([false, "Tide tables", null, "api", ""]);
    });
  }

  test("is the one you had in view on each visit, also after another project", async () => {
    const panel = await left();
    await goTo(panel, "s2");
    expect([panel.chart.name, panel.error]).toEqual(["Ferry planner", ""]);
    await goTo(panel, "s4");
    expect([panel.chart.name, panel.error]).toEqual(["Ferry planner", "The chart could not be read: no route to host"]);
    press(panel, "f");
    expect(ran.at(-1)[1].props.project).toEqual({ folder: "/code/ferry", on: null, label: "Ferry planner" });
    await goTo(panel, "s1");
    expect([panel.chart.name, panel.focus, panel.error]).toEqual(["Tide tables", "api", ""]);
  });

  test("gives way to the chart of the machine itself, once that was read", async () => {
    disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
    herdr.spaces().push({ id: "s5", name: "beacon", folder: "/srv/beacon", machine: "laptop", active: false, tabs: [{ id: "s5-terminal", active: true }] });
    const panel = await ready();
    await openCard(panel, "/code/tide");
    await goTo(panel, "s5");
    await goTo(panel, "s2");
    const { exec } = herdr;
    herdr.exec = (command, args, options) => (options?.on === "laptop" ? Promise.reject(new Error("no route to laptop")) : exec(command, args, options));
    await goTo(panel, "s5");
    expect([panel.chart.name, panel.chartOn, panel.error]).toEqual(["Beacon", "laptop", "The chart could not be read: no route to laptop"]);
  });

  const waysBack = {
    "the terminal": (panel) => goTo(panel, "s1"),
    "the terminal, by way of another project": async (panel) => {
      await goTo(panel, "s2");
      expect(panel.chart.name).toBe("Ferry planner");
      await goTo(panel, "s1");
    },
    "its card on home": async (panel) => {
      press(panel, "h");
      await openCard(panel, "/code/tide");
      await drawn(panel);
    },
  };
  for (const [name, goBack] of Object.entries(waysBack)) {
    test(`opens on the level and the card you went to meanwhile when you are back by ${name}`, async () => {
      const panel = await left();
      panel.showLevel("site.pages", "f:site/src/pages/port.tsx", cx);
      await drawn(panel);
      await goBack(panel);
      expect([panel.chart.name, panel.focus, panel.selected, panel.error]).toEqual(["Tide tables", "site.pages", "f:site/src/pages/port.tsx", ""]);
      press(panel, "b");
      await drawn(panel);
      expect(panel.focus).toBe("api");
    });
  }

  test("opens as you last saw it when the terminal came by its older level while home was open", async () => {
    herdr.spaces().push({ id: "s6", name: "lib", folder: "/code/tide/lib", machine: null, active: false, tabs: [] });
    const panel = await left();
    await goTo(panel, "s6");
    panel.showLevel("site.pages", null, cx);
    await drawn(panel);
    press(panel, "h");
    await goTo(panel, "s1");
    await goTo(panel, "s4");
    await goTo(panel, "s1");
    await openCard(panel, "/code/tide");
    await drawn(panel);
    expect([panel.chart.name, panel.focus]).toEqual(["Tide tables", "site.pages"]);
  });

  describe("and f to a tab that has it open", () => {
    const withTab = async () => {
      disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
      herdr.spaces().push({ id: "s5", name: "beacon", folder: "/srv/beacon", machine: "laptop", active: false, tabs: [{ id: "s5-terminal", active: true }, { id: "ours", active: false }] });
      const props = { tab: true, space: "s5", isDirect: true, project: { folder: "/srv/beacon", on: "laptop", label: "Beacon" } };
      const tab = await ready(props);
      tab.showLevel("api", null, cx);
      await drawn(tab);
      const panel = await ready();
      await goTo(panel, "s5");
      click(panel.render(cx), "home-laptop:/srv/beacon", cx);
      await drawn(panel);
      const { exec } = herdr;
      const machine = { isAway: true, answer: null };
      herdr.exec = async (command, args, options) => {
        if (options?.on === "laptop" && machine.isAway) await (machine.answer ?? Promise.reject(new Error("no route to laptop")));
        return exec(command, args, options);
      };
      const pressF = async (place) => {
        herdr.props = () => ({});
        herdr.panes = () => [{ mod: "chartroom", tab: "ours" }];
        Object.assign(panel, place);
        setSystemTime(NOW + 1000);
        press(panel, "f");
        expect(ran.at(-1)).toEqual(["tab.select", { id: "ours" }]);
        herdr.props = () => props;
        await drawn(tab);
      };
      return { tab, machine, pressF };
    };

    test("goes to the level while its machine does not answer, and stays where you go after that", async () => {
      const { tab, machine, pressF } = await withTab();
      await pressF({ focus: "site.pages" });
      expect([tab.chart.name, tab.focus, tab.error]).toEqual(["Beacon", "site.pages", "The chart could not be read: no route to laptop"]);
      tab.showLevel("api.routes", null, cx);
      await drawn(tab);
      machine.isAway = false;
      tab.refresh(cx);
      await drawn(tab);
      expect([tab.focus, tab.error]).toEqual(["api.routes", ""]);
    });

    test("goes there before the machine has answered", async () => {
      const { tab, machine, pressF } = await withTab();
      machine.answer = new Promise(() => {});
      await pressF({ focus: "site.pages" });
      expect([tab.focus, tab.isReading]).toEqual(["site.pages", true]);
    });

    test("stays where it is when its chart does not have that level, also when the machine answers later", async () => {
      const { tab, machine, pressF } = await withTab();
      await pressF({ focus: "not.yet" });
      expect(tab.focus).toBe("api");
      machine.isAway = false;
      tab.refresh(cx);
      await drawn(tab);
      expect([tab.focus, tab.error]).toEqual(["api", ""]);
    });
  });

  describe("and the code moved on", () => {
    const REPOS = [{ path: "", head: "0123456789abcdef0123456789abcdef01234567" }];
    const drawing = { step: "describe", isUpdate: true, done: 4, total: 9, files: 9, kept: 1, startedAt: before(0) };
    const behind = (folder, name) => {
      const chart = JSON.parse(chartOf(name, 2));
      disk[folder] = { chart: JSON.stringify({ ...chart, meta: { ...chart.meta, repos: REPOS } }) };
      const { exec } = herdr;
      herdr.exec = async (command, args, options) => (args[1] === CHANGED && options?.on !== "gone" ? { code: 0, stdout: "2 1\n", stderr: "" } : exec(command, args, options));
    };
    const offers = async (panel) => {
      panel.checkChanged(cx);
      await settle();
      const shown = panel.render(cx);
      const { canDraw, canDrawAgain } = panel.keyState(panel.view(cx));
      return { says: wordsIn(shown).some((one) => one.startsWith("The code moved on")), strip: Boolean(withId(shown, "update-chart")), header: Boolean(withId(shown, "redraw")), u: canDraw, again: canDrawAgain };
    };

    for (const [name, update] of Object.entries({
      "the button in the strip": (panel) => click(panel.render(cx), "update-chart", cx),
      "the button in the header": (panel) => click(panel.render(cx), "redraw", cx),
      u: (panel) => press(panel, "u"),
    })) {
      test(`is updated by ${name}, and shows how far that is until the new chart is there`, async () => {
        behind("/code/tide", "Tide tables");
        const panel = await left();
        expect(await offers(panel)).toEqual({ says: true, strip: true, header: true, u: true, again: true });
        update(panel);
        for (let turn = 0; turn < 40 && !panel.isDrawing; turn += 1) await Promise.resolve();
        expect([started, said, panel.isDrawing, panel.chartOn, panel.place.on]).toEqual([["/code/tide"], [], true, null, "gone"]);
        Object.assign(disk["/code/tide"], { isDrawing: true, progress: drawing });
        panel.refresh(cx);
        await drawn(panel);
        expect([panel.progress.done, panel.isDrawing, panel.error]).toEqual([4, true, "The chart could not be read: no route to host"]);
        disk["/code/tide"] = { chart: chartOf("Tide tables, updated", 0), progress: { step: "done" } };
        panel.refresh(cx);
        await drawn(panel);
        expect([panel.chart.name, panel.isDrawing, panel.focus, panel.error]).toEqual(["Tide tables, updated", false, "api", "The chart could not be read: no route to host"]);
        await goTo(panel, "s2");
        await goTo(panel, "s4");
        expect(panel.chart.name).toBe("Ferry planner");
        await goTo(panel, "s1");
        expect([panel.chart.name, panel.focus]).toEqual(["Tide tables, updated", "api"]);
      });
    }

    for (const [name, id] of [["the machine of the terminal", "s5"], ["another machine than the terminal's", "s4"]]) {
      test(`is not updated, and nothing offers it, when it is of ${name}`, async () => {
        behind("/srv/beacon", "Beacon");
        herdr.spaces().push({ id: "s5", name: "beacon", folder: "/srv/beacon", machine: "laptop", active: false, tabs: [] });
        const panel = await ready();
        await openCard(panel, "/code/tide");
        for (const one of new Set(["s5", id])) await goTo(panel, one);
        expect([panel.chart.name, panel.chartOn, await offers(panel)]).toEqual(["Beacon", "laptop", { says: true, strip: false, header: false, u: false, again: false }]);
        press(panel, "u");
        await settle();
        expect([started, said.at(-1)?.body]).toEqual([[], "Drawing a chart needs the project on this computer."]);
      });
    }

    test("shows its update to the end when that was started before the terminal went there", async () => {
      disk["/code/tide"] = { ...disk["/code/tide"], isDrawing: true, progress: drawing };
      const panel = await left({ focus: null });
      expect([panel.isDrawing, panel.progress.done]).toEqual([true, 4]);
      disk["/code/tide"] = { chart: chartOf("Tide tables, updated", 0), progress: { step: "done" } };
      panel.refresh(cx);
      await drawn(panel);
      expect([panel.chart.name, panel.isDrawing]).toEqual(["Tide tables, updated", false]);
    });

    test("gives way to the chart of the machine when that answers while the update is read", async () => {
      disk["/code/tide"] = { ...disk["/code/tide"], isDrawing: true, progress: drawing };
      disk["/srv/dock"] = { chart: chartOf("Dock", 4) };
      const panel = await left({ focus: null });
      disk["/code/tide"] = { chart: chartOf("Tide tables, updated", 0), progress: { step: "done" } };
      const { exec } = herdr;
      let goOn;
      const waiting = new Promise((resolve) => (goOn = resolve));
      herdr.exec = async (command, args, options) => {
        if (args[1] !== FIND_MAP) return exec(command, args, options);
        const answer = await exec(command, args, options?.on === "gone" ? {} : options);
        if (options?.on !== "gone") await waiting;
        return answer;
      };
      panel.refresh(cx);
      await drawn(panel);
      expect([panel.chart.name, panel.chartOn, panel.error]).toEqual(["Dock", "gone", ""]);
      goOn();
      await drawn(panel);
      expect([panel.chart.name, panel.folder, panel.chartOn, panel.isDrawing]).toEqual(["Dock", "/srv/dock", "gone", false]);
    });
  });

  test("is the one f opens, not the project you picked there", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    panel.pin({ folder: "/srv/dock", on: "gone", label: "dock" }, cx);
    await drawn(panel);
    expect([panel.chart.name, panel.place.on]).toEqual(["Tide tables", "gone"]);
    press(panel, "f");
    expect(ran.at(-1)[1].props.project).toEqual(TIDE);
  });

  test("is the one f opens on the same level, also when it is of the machine of the project you picked", async () => {
    disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
    herdr.spaces().push({ id: "s5", name: "beacon", folder: "/srv/beacon", machine: "laptop", active: false, tabs: [] }, { id: "s6", name: "pier", folder: "/srv/pier", machine: "laptop", active: false, tabs: [] });
    const panel = await ready();
    await openCard(panel, "/code/tide");
    await goTo(panel, "s5");
    panel.showLevel("api", null, cx);
    await drawn(panel);
    const { exec } = herdr;
    let answer = () => Promise.reject(new Error("no route to laptop"));
    herdr.exec = (command, args, options) => (options?.on === "laptop" ? answer() : exec(command, args, options));
    for (const silent of [false, true]) {
      if (silent) answer = () => new Promise(() => {});
      panel.pin({ folder: "/srv/pier", on: "laptop", label: "pier" }, cx);
      await drawn(panel);
      expect([panel.chart.name, panel.place.cwd]).toEqual(["Beacon", "/srv/pier"]);
      press(panel, "f");
      expect(ran.at(-1)[1]).toMatchObject({ space: "s5", props: { project: { folder: "/srv/beacon", on: "laptop", label: "Beacon" }, focus: "api", selected: null } });
      panel.pin(null, cx);
      await drawn(panel);
    }
  });

  test("opens its files with o on its own machine, in a tab of its project", async () => {
    const panel = await left();
    const { level } = panel.view(cx);
    const card = [...level.inside, ...level.outside].find((one) => one.kind === "file");
    panel.selected = card.id;
    press(panel, "o");
    await settle();
    expect(askedFor(FIND_EDITOR)).toEqual([[`/code/tide/${card.path}`, null]]);
    expect(ran.map(([name, { space, folder }]) => [name, space, folder])).toEqual([["tab.new", "s1", "/code/tide"]]);
    expect(panel.statusNote).toBe("");
  });

  test("is compared with the code on its own machine", async () => {
    const chart = JSON.parse(disk["/code/tide"].chart);
    disk["/code/tide"].chart = JSON.stringify({ ...chart, meta: { ...chart.meta, repos: [{ path: "", head: "0123456789abcdef0123456789abcdef01234567" }] } });
    const panel = await left();
    panel.checkChanged(cx);
    await settle();
    expect(askedFor(CHANGED)).toEqual([["/code/tide", null]]);
  });

  describe("and Stop", () => {
    const draws = (folder) => Object.assign((disk[folder] ??= {}), { isDrawing: true, progress: { step: "describe", isUpdate: true, done: 1, total: 9, files: 9, kept: 1, startedAt: before(0) } });
    const keepSilent = () => {
      const { exec } = herdr;
      herdr.exec = (command, args, options) => (options?.on === "gone" ? new Promise(() => {}) : exec(command, args, options));
    };
    const saysOfIt = (panel) => words(panel).filter((one) => /last drawing|The drawing/.test(one));

    test("ends the drawing on this computer, and the panel no longer says it draws", async () => {
      draws("/code/tide");
      const panel = await left({ focus: null });
      expect(words(panel)).toContain("Stop");
      press(panel, "s");
      await settle();
      expect([askedFor(STOP_DRAW), disk["/code/tide"].isDrawing, said]).toEqual([[["/code/tide", null]], false, []]);
      expect([panel.isDrawing, words(panel).includes("Stop"), panel.chart.name]).toEqual([false, false, "Tide tables"]);
    });

    test("says nothing of an update you stopped while that machine keeps silent", async () => {
      draws("/code/tide");
      const panel = await left({ focus: null });
      keepSilent();
      await goTo(panel, "s1");
      await goTo(panel, "s4");
      expect([panel.isDrawing, panel.place.on, panel.error]).toEqual([true, "gone", ""]);
      press(panel, "s");
      await drawn(panel);
      expect([panel.isDrawing, disk["/code/tide"].progress.step, saysOfIt(panel)]).toEqual([false, "stopped", []]);
    });

    test("ends a first drawing on this computer, and the panel says it was stopped", async () => {
      disk["/code/harbour"] = { isDrawing: true, progress: { step: "describe", done: 1, total: 9, files: 9, kept: 1, startedAt: before(0), parts: [{ label: "Harbour", kind: "ui", files: 9, done: 1 }] } };
      const panel = await ready();
      await goTo(panel, "s3");
      await openCard(panel, "/code/harbour");
      await goTo(panel, "s4");
      expect([panel.isDrawing, panel.chart, panel.place.on]).toEqual([true, null, "gone"]);
      press(panel, "s");
      await drawn(panel);
      expect([panel.isDrawing, saysOfIt(panel)]).toEqual([false, ["The drawing was stopped"]]);
    });

    test("ends the drawing on another machine than the terminal's, and the panel says nothing about it", async () => {
      herdr.spaces().push({ id: "s5", name: "beacon", folder: "/srv/beacon", machine: "laptop", active: false, tabs: [] });
      disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
      draws("/srv/beacon");
      const panel = await ready();
      await openCard(panel, "/code/tide");
      await goTo(panel, "s5");
      keepSilent();
      await goTo(panel, "s4");
      expect([panel.chart.name, panel.chartOn, panel.isDrawing]).toEqual(["Beacon", "laptop", true]);
      press(panel, "s");
      await drawn(panel);
      expect([askedFor(STOP_DRAW), panel.isDrawing, saysOfIt(panel)]).toEqual([[["/srv/beacon", "laptop"]], false, []]);
    });

    test("says so when it cannot reach the machine of the drawing", async () => {
      herdr.spaces().push({ id: "s5", name: "beacon", folder: "/srv/beacon", machine: "laptop", active: false, tabs: [] });
      disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
      draws("/srv/beacon");
      const panel = await ready();
      panel.pin({ folder: "/srv/beacon", on: "laptop", label: "beacon" }, cx);
      await drawn(panel);
      expect([panel.chartOn, panel.isDrawing]).toEqual(["laptop", true]);
      const { exec } = herdr;
      herdr.exec = (command, args, options) => (options?.on === "laptop" ? Promise.reject(new Error("no route to laptop")) : exec(command, args, options));
      panel.stop(cx);
      await settle();
      expect(said).toEqual([{ title: "Chartroom", body: "The drawing in /srv/beacon did not stop: no route to laptop", level: "warning" }]);
      expect(panel.isDrawing).toBe(true);
    });

    test("ends a first drawing here, also after a chart of another machine was in view", async () => {
      disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
      const panel = await ready();
      await openCard(panel, "/code/tide");
      panel.pin({ folder: "/srv/beacon", on: "laptop", label: "beacon" }, cx);
      await drawn(panel);
      expect([panel.chart.name, panel.chartOn]).toEqual(["Beacon", "laptop"]);
      panel.pin({ folder: "/code/harbour", on: null, label: "harbour" }, cx);
      await drawn(panel);
      expect([panel.chart, panel.kind]).toEqual([null, "none"]);
      panel.draw(cx);
      for (let turn = 0; turn < 40 && !panel.isDrawing; turn += 1) await Promise.resolve();
      expect([started, panel.isDrawing]).toEqual([["/code/harbour"], true]);
      panel.stop(cx);
      await settle();
      expect(askedFor(STOP_DRAW)).toEqual([["/code/harbour", null]]);
    });
  });
});

describe("a chart you come back to", () => {
  const drawn = async (panel) => {
    for (let turn = 0; turn < 3; turn += 1) {
      panel.render(cx);
      await settle();
    }
  };
  const terminalTo = async (panel, id) => {
    for (const space of herdr.spaces()) space.active = space.id === id;
    await drawn(panel);
  };
  const lookOf = ({ chart, focus, selected, zoom, pan }) => ({ chart: chart.name, focus, selected, zoom, pan: { ...pan } });
  const isShown = (panel) => {
    const card = panel.view(cx).laid.cards.find((one) => one.id === panel.selected);
    return card.y >= panel.pan.y && card.y + card.h <= panel.pan.y + panel.visible().height;
  };
  const inTide = async () => {
    const { exec } = herdr;
    herdr.exec = async (command, args, options) => (command === "bun" ? { code: 0, stdout: JSON.stringify(inColumn(JSON.parse(args.slice(1).join("")))), stderr: "" } : exec(command, args, options));
    const panel = await ready();
    panel.resized({ width: 460, height: 300 }, cx);
    await openCard(panel, "/code/tide");
    await drawn(panel);
    return panel;
  };
  const atCard = async (panel) => {
    press(panel, "=");
    await drawn(panel);
    press(panel, "up");
    await drawn(panel);
    const look = lookOf(panel);
    expect([look.selected === null, look.zoom > 1, look.pan.y > 0, isShown(panel)]).toEqual([false, true, true, true]);
    return look;
  };
  const byP = async (panel, folder) => {
    press(panel, "p");
    const row = folder ? 1 + panel.projects().findIndex((one) => one.folder === folder) : 0;
    while (panel.cursor > row) press(panel, "up");
    while (panel.cursor < row) press(panel, "down");
    press(panel, "enter");
    await drawn(panel);
  };

  test("has its zoom, its place and its card after p to another project and back", async () => {
    const panel = await inTide();
    await byP(panel, "/code/tide");
    const look = await atCard(panel);
    await byP(panel, "/code/ferry");
    expect([panel.chart.name, panel.zoom, panel.pan]).toEqual(["Ferry planner", null, { x: 0, y: 0 }]);
    await byP(panel, "/code/tide");
    expect(lookOf(panel)).toEqual(look);
    await byP(panel, "/code/tide");
    expect(lookOf(panel)).toEqual(look);
  });

  const message = (panel, { card, focus = null }) => {
    panel.openGoal({ kind: "ask", folder: "/code/tide", label: "Tide tables", card, focus, ask: "1" }, cx);
    return drawn(panel);
  };

  test("keeps its zoom and its place for a message about a card in view, and moves no more than it takes for another", async () => {
    const panel = await inTide();
    const look = await atCard(panel);
    await message(panel, { card: look.selected });
    expect([lookOf(panel), panel.shownAnswer]).toEqual([look, "1"]);
    press(panel, "h");
    await message(panel, { card: look.selected });
    expect([panel.isHome, lookOf(panel)]).toEqual([false, look]);
    const [first] = panel.view(cx).laid.cards;
    await message(panel, { card: first.id });
    expect([panel.selected, panel.zoom, isShown(panel)]).toEqual([first.id, look.zoom, true]);
    expect(panel.pan.y).toBeLessThan(look.pan.y);
    press(panel, "b");
    await drawn(panel);
    expect(lookOf(panel)).toEqual(look);
  });

  test("opens the level of a message about a card on another one from its beginning", async () => {
    const panel = await inTide();
    await atCard(panel);
    await message(panel, { card: "f:site/src/pages/port.tsx", focus: "site.pages" });
    expect([panel.focus, panel.selected, panel.zoom, isShown(panel)]).toEqual(["site.pages", "f:site/src/pages/port.tsx", null, true]);
  });

  const spaceOn = (folder, machine = null) => herdr.spaces().push({ id: folder, name: folder, folder, machine, active: false, tabs: [{ id: `${folder}-terminal`, active: true }] });

  test("opens with p where you left it when its space is on a folder inside it", async () => {
    spaceOn("/code/tide/apps/web");
    const panel = await inTide();
    await terminalTo(panel, "/code/tide/apps/web");
    panel.showLevel("api", null, cx);
    await drawn(panel);
    const look = await atCard(panel);
    await byP(panel, "/code/ferry");
    expect([panel.chart.name, panel.focus]).toEqual(["Ferry planner", null]);
    await byP(panel, "/code/tide/apps/web");
    expect(lookOf(panel)).toEqual(look);
    press(panel, "b");
    await drawn(panel);
    expect(panel.focus).toBe(null);
    panel.showLevel("site.pages", null, cx);
    await drawn(panel);
    await terminalTo(panel, "s2");
    await byP(panel, "/code/ferry");
    await byP(panel, "/code/tide");
    panel.showLevel("site", null, cx);
    await drawn(panel);
    await byP(panel, "/code/ferry");
    await byP(panel, "/code/tide/apps/web");
    expect([panel.chart.name, panel.focus]).toEqual(["Tide tables", "site"]);
  });

  test("keeps a level of its own when it is inside another project with a chart", async () => {
    disk["/code/tide/apps/web"] = { chart: chartOf("Web app", 1) };
    spaceOn("/code/tide/apps/web");
    const panel = await inTide();
    panel.showLevel("api", null, cx);
    await drawn(panel);
    await byP(panel, "/code/tide/apps/web");
    expect([panel.chart.name, panel.focus]).toEqual(["Web app", null]);
    panel.showLevel("site", null, cx);
    await drawn(panel);
    for (const [folder, name, focus] of [["/code/tide", "Tide tables", "api"], ["/code/tide/apps/web", "Web app", "site"], ["/code/ferry", "Ferry planner", null], ["/code/tide/apps/web", "Web app", "site"], ["/code/tide", "Tide tables", "api"]]) {
      await byP(panel, folder);
      expect([panel.chart.name, panel.focus]).toEqual([name, focus]);
    }
  });

  test("opens with Choose a folder… where you left it, also for a folder inside it, and tells of its card", async () => {
    const panel = await inTide();
    herdr.pickFolder = async () => "/code/tide/src";
    for (const [from, focus, card] of [["home", "api", "n:api.routes"], ["ferry", "site", "n:site.pages"], ["home", "api", "n:api.routes"]]) {
      await byP(panel, "/code/tide");
      panel.showLevel(focus, card, cx);
      await drawn(panel);
      await byP(panel, "/code/ferry");
      if (from === "home") press(panel, "h");
      ran.length = 0;
      panel.chooseFolder(cx);
      await drawn(panel);
      expect([panel.isHome, panel.chart.name, panel.focus, panel.selected]).toEqual([false, "Tide tables", focus, card]);
      expect(panel.explanation).not.toBeNull();
    }
  });

  test("opens with p on the level you saw last by way of the terminal", async () => {
    const panel = await inTide();
    await byP(panel, "/code/tide");
    panel.showLevel("api", null, cx);
    await drawn(panel);
    await byP(panel, null);
    panel.showLevel("site.pages", null, cx);
    await drawn(panel);
    await terminalTo(panel, "s2");
    expect(panel.chart.name).toBe("Ferry planner");
    await byP(panel, "/code/tide");
    expect([panel.chart.name, panel.focus]).toEqual(["Tide tables", "site.pages"]);
  });
});

describe("a chart that is still being read", () => {
  const terminalTo = (panel, id) => {
    for (const space of herdr.spaces()) space.active = space.id === id;
    panel.render(cx);
  };
  const untilFound = async (panel, folder) => {
    for (let turn = 0; turn < 40 && !(panel.folder === folder && panel.kind === "chartroom"); turn += 1) await Promise.resolve();
    expect([panel.folder, panel.kind, panel.chart]).toEqual([folder, "chartroom", null]);
  };
  const says = (panel) => words(panel).filter((one) => /^(No chart|Looking for|Draw the chart|The chart could)/.test(one));

  test("is looked for when you come back to it, not said to be missing", async () => {
    const panel = await ready();
    await openCard(panel, "/code/tide");
    terminalTo(panel, "s2");
    await untilFound(panel, "/code/ferry");
    terminalTo(panel, "s1");
    await settle();
    expect(panel.chart.name).toBe("Tide tables");
    terminalTo(panel, "s2");
    expect(says(panel)).toEqual([]);
    await untilFound(panel, "/code/ferry");
    expect(says(panel)).toEqual(["Looking for a chart…"]);
    await settle();
    expect([panel.chart.name, says(panel)]).toEqual(["Ferry planner", []]);
  });

  test("leaves home open with the reason when its machine fell asleep after you passed by it", async () => {
    herdr.spaces().push({ id: "s4", name: "beacon", folder: "/srv/beacon", machine: "laptop", active: false, tabs: [] });
    disk["/srv/beacon"] = { chart: chartOf("Beacon", 3) };
    const panel = await ready();
    await openCard(panel, "/code/tide");
    terminalTo(panel, "s4");
    await untilFound(panel, "/srv/beacon");
    terminalTo(panel, "s1");
    await settle();
    const { exec } = herdr;
    herdr.exec = (command, args, options) => (options?.on === "laptop" ? Promise.reject(new Error("no route to laptop")) : exec(command, args, options));
    press(panel, "h");
    await settle();
    click(panel.render(cx), "home-laptop:/srv/beacon", cx);
    await settle();
    expect([panel.isHome, panel.homeError]).toEqual([true, "The chart could not be read: no route to laptop"]);
  });

  test("is looked for at the end of its first drawing, without Draw the chart in between", async () => {
    disk["/code/harbour"] = { isDrawing: true, progress: { step: "build", done: 9, total: 9 } };
    const panel = await ready();
    await openCard(panel, "/code/harbour");
    expect([panel.isDrawing, panel.kind]).toEqual([true, "none"]);
    disk["/code/harbour"] = { chart: chartOf("Harbour", 0), progress: { step: "done" } };
    panel.refresh(cx);
    await untilFound(panel, "/code/harbour");
    expect(says(panel)).toEqual(["Looking for a chart…"]);
    await settle();
    expect(panel.chart.name).toBe("Harbour");
  });

  test("keeps its reason and Draw the chart while a broken one is read again", async () => {
    disk["/code/ferry"].chart = disk["/code/ferry"].chart.slice(0, -100);
    const panel = await ready();
    await openCard(panel, "/code/ferry");
    const broken = says(panel);
    expect(broken).toEqual([expect.stringMatching(/^The chart could not be read/), "No chart of ferry yet", "Draw the chart"]);
    let isAnswered = false;
    const { exec } = herdr;
    herdr.exec = async (command, args, options) => {
      const answer = await exec(command, args, options);
      isAnswered = args[1] === FIND_MAP;
      return answer;
    };
    panel.refresh(cx);
    while (!isAnswered) await Promise.resolve();
    for (let turn = 0; turn < 3; turn += 1) await Promise.resolve();
    expect([panel.isReading, says(panel)]).toEqual([true, broken]);
    await settle();
    expect([panel.isReading, says(panel)]).toEqual([false, broken]);
  });
});

describe("a chart that cannot be read", () => {
  test("is drawn by Draw on home when its file is empty", async () => {
    disk["/code/harbour"] = { chart: "", progress: { step: "done" } };
    const { exec } = herdr;
    herdr.exec = async (command, args, options) => {
      const result = await exec(command, args, options);
      return args[1] === FIND_MAP && args[3] === "/code/harbour" ? { ...result, stdout: ["/code/harbour", "idle", "", "", "chartroom 0:1", ""].join("\n") } : result;
    };
    const panel = await ready();
    click(panel.render(cx), "home-draw-:/code/harbour", cx);
    await settle();
    expect([started, panel.isHome]).toEqual([["/code/harbour"], false]);
  });

  test("leaves home with the reason and a way to draw it when its card is opened", async () => {
    const panel = await ready();
    disk["/code/ferry"].chart = disk["/code/ferry"].chart.slice(0, -100);
    await openCard(panel, "/code/ferry");
    expect([panel.isHome, started]).toEqual([false, []]);
    expect(words(panel).some((one) => one.startsWith("The chart could not be read: the chart is not valid JSON"))).toBe(true);
    click(panel.render(cx), "draw", cx);
    await settle();
    expect(started).toEqual(["/code/ferry"]);
  });

  test("keeps home with the reason when it is the machine that does not answer", async () => {
    const panel = await ready();
    disk["/code/ferry"].isBroken = true;
    await openCard(panel, "/code/ferry");
    expect(panel.isHome).toBe(true);
    expect(words(panel)).toContain("The chart could not be read: permission denied");
  });
});

describe("a project opened from home, seen from more than one folder", () => {
  const terminalIn = (cwd) => {
    herdr.spaces()[0].folder = cwd;
  };
  const moved = async (panel, cwd) => {
    terminalIn(cwd);
    panel.render(cx);
    await settle();
    panel.render(cx);
    await settle();
  };
  const goTo = async (panel, focus) => {
    panel.showLevel(focus, null, cx);
    await settle();
  };
  const opened = async () => {
    terminalIn("/code/tide/src");
    const panel = await ready();
    await openCard(panel, "/code/tide");
    return panel;
  };

  test("opens on the level you saw last, not on that of the first folder", async () => {
    const panel = await opened();
    await goTo(panel, "api");
    await moved(panel, "/code/tide/lib");
    await goTo(panel, "site");
    press(panel, "h");
    await moved(panel, "/code/ferry");
    await openCard(panel, "/code/tide");
    expect([panel.chart.name, panel.focus]).toEqual(["Tide tables", "site"]);
  });

  test("opens on the level you saw last when it was picked before and followed after", async () => {
    const panel = await opened();
    press(panel, "h");
    await moved(panel, "/code/ferry");
    await openCard(panel, "/code/tide");
    expect(panel.pinned.folder).toBe("/code/tide");
    await goTo(panel, "api");
    panel.pin(null, cx);
    await moved(panel, "/code/tide/lib");
    await goTo(panel, "site");
    press(panel, "h");
    await moved(panel, "/code/ferry");
    await openCard(panel, "/code/tide");
    expect([panel.chart.name, panel.focus]).toEqual(["Tide tables", "site"]);
  });

  test("opens on the level you saw last when the terminal went through another folder of it while home was open", async () => {
    const panel = await opened();
    await goTo(panel, "api");
    await moved(panel, "/code/tide/lib");
    await goTo(panel, "site");
    press(panel, "h");
    await moved(panel, "/code/tide/src");
    await openCard(panel, "/code/tide");
    expect([panel.chart.name, panel.focus]).toEqual(["Tide tables", "site"]);
    press(panel, "h");
    await moved(panel, "/code/tide/src");
    await moved(panel, "/code/ferry");
    await openCard(panel, "/code/tide");
    expect(panel.focus).toBe("site");
  });

  test("stays on the level in view for a message about its chart, also in the side panel", async () => {
    const panel = await opened();
    await goTo(panel, "api");
    press(panel, "h");
    await settle();
    await openCard(panel, "/code/tide");
    await goTo(panel, "site");
    panel.openGoal({ kind: "chart", folder: "/code/tide", label: "Tide tables", focus: null, card: null }, cx);
    await settle();
    expect([panel.isHome, panel.chart.name, panel.focus]).toEqual([false, "Tide tables", "site"]);
  });

  test("opens at the zoom, the place and the steps you left when its other folder has the same level and card", async () => {
    const panel = await opened();
    await goTo(panel, "api");
    await moved(panel, "/code/tide/lib");
    await goTo(panel, "site");
    await goTo(panel, "api");
    Object.assign(panel, { zoom: 1.4, pan: { x: -30, y: 40 } });
    press(panel, "h");
    await moved(panel, "/code/tide/src");
    await openCard(panel, "/code/tide");
    expect(panel).toMatchObject({ focus: "api", selected: null, zoom: 1.4, pan: { x: -30, y: 40 } });
    press(panel, "b");
    await settle();
    expect(panel.focus).toBe("site");
  });

  test("shows its newest chart on that level when it was updated meanwhile", async () => {
    const panel = await opened();
    await goTo(panel, "site");
    press(panel, "h");
    await moved(panel, "/code/ferry");
    disk["/code/tide"].chart = chartOf("Tide tables, updated", 1);
    await openCard(panel, "/code/tide");
    await settle();
    expect([panel.chart.name, panel.focus]).toEqual(["Tide tables, updated", "site"]);
  });
});
