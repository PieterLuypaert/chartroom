import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import { called, click, element, nested, withId, wordsIn } from "./fake-gpui.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { explainKey, FIND_ASKS, FIND_ENDED, FIND_EXPLAIN, FIND_HOME, FIND_MAP, START_ASK, START_DRAW, COUNT_FILES } = await import("../mods/chartroom/find.js");
const { default: Chartroom } = await import("../mods/chartroom/main.js");

const chartFile = JSON.parse(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const COLORS = Object.fromEntries(["background", "chrome", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent", "solid", "solid_foreground", "working", "blocked"].map((name) => [name, `#${name}`]));
const NOW = Date.parse("2026-12-24T12:00:00Z");
const LOOK_MS = 3000;
const { localStorage: hadStorage, window: hadWindow } = globalThis;
const chartOf = (name) => JSON.stringify({ ...chartFile, meta: { ...chartFile.meta, repos: [] }, project: { name, summary: "" } });
const at = (seconds = 0) => new Date(Date.now() + seconds * 1000).toISOString();

let disk;
let memory;
let layoutNow;
let ran;
let later;
let told;
let sounds;
let looks;
let copies;
let front;
let button;
let hearing;

const cxOf = (copy) => {
  const cx = {
    notify() {}, bind_keys() {}, stop_propagation() {},
    focus_handle: () => ({ focus() {}, release() {} }),
    new: nested,
    spawn: (work) => void work(cx),
    timer: { every: (ms, work) => copy.ticks.push([ms, () => work(cx)]), after: (_ms, work) => later.push(() => as(copy, () => work(cx))) },
  };
  return cx;
};
const as = (copy, act) => {
  herdr.props = () => copy.props;
  return act();
};
const settle = async () => {
  for (let turn = 0, quiet = 0; turn < 40 && quiet < 12; turn += 1) {
    quiet = later.length ? 0 : quiet + 1;
    later.splice(0).forEach((work) => work());
    await Bun.sleep(0);
  }
};
const start = (props = {}) => {
  const copy = { props, ticks: [], view: new Chartroom() };
  copy.cx = cxOf(copy);
  hearing = copy;
  as(copy, () => copy.view.init(props, copy.cx));
  if (!props.button) as(copy, () => copy.view.resized({ width: 1100, height: 760 }, copy.cx));
  copies.push(copy);
  return copy;
};
const draw = async (copy) => {
  as(copy, () => copy.view.render(copy.cx));
  await settle();
  as(copy, () => copy.view.render(copy.cx));
  await settle();
  return copy;
};
const look = async (seconds = 3) => {
  setSystemTime(Date.now() + seconds * 1000);
  for (const copy of [...copies]) for (const [ms, tick] of copy.ticks) if (ms === LOOK_MS) as(copy, tick);
  await settle();
};
const open = async (copy, folder) => {
  await draw(copy);
  if (!copy.view.isHome) as(copy, () => copy.view.goHome(copy.cx));
  as(copy, () => click(copy.view.render(copy.cx), `home-:${folder}`, copy.cx));
  await settle();
  return copy;
};
const pick = async (copy, focus, card) => {
  as(copy, () => copy.view.showLevel(focus, card, copy.cx, (cx) => copy.view.explainSoon(cx)));
  await settle();
};
const does = async (copy, act) => {
  as(copy, () => act(copy.view, copy.cx));
  await settle();
};
const isShownNow = ({ props }) => props.button || (props.tab ? herdr.spaces().some((space) => space.active && space.id === props.space) : !layoutNow.children[1].hidden);
const clickOn = async (message) => {
  for (const copy of copies.filter(isShownNow)) {
    hearing = copy;
    as(copy, () => copy.hear(message.action.name.replace("chartroom.", "")));
    await settle();
  }
};
const hide = (isHidden) => {
  layoutNow.children[1].hidden = isHidden;
};
const clickServer = async (copy, more = {}) => {
  memory.set("chartroom.targets", JSON.stringify([{ number: 4, kind: "explain", folder: "/sea/tide", label: "Tide tables", card: "n:api", focus: null, ask: null, isTab: false, space: "tide", ...more }]));
  setSystemTime(Date.now() + 1000);
  await clickOn({ action: { name: "chartroom.ready-4" } });
  await draw(copy);
};
const spaceTab = (id, tab, isShown = true) => {
  const space = herdr.spaces().find((one) => one.id === id);
  if (tab && !space.tabs.some((one) => one.id === tab)) space.tabs.push({ id: tab });
  for (const one of space.tabs) one.active = one.id === (isShown ? tab : `${id}-terminal`);
};
const goTo = (id) => {
  for (const space of herdr.spaces()) space.active = space.id === id;
};
const TAB = (space, folder) => ({ tab: true, space, project: { folder, on: null, label: folder } });
const ended = (folder, more = {}) => Object.assign(disk[folder], { isDrawing: false, chart: disk[folder].newChart, progress: { step: "done", startedAt: disk[folder].progress.startedAt, isUpdate: disk[folder].isUpdate, ...more } });
const onDisk = (root, file) => (file === "progress.json" ? disk[root].progress : disk[root].files?.[file]) ?? null;

beforeEach(() => {
  resetHerdr();
  setSystemTime(NOW);
  disk = {
    "/sea/tide": { chart: chartOf("Tide tables"), newChart: chartOf("Tide tables"), files: {} },
    "/sea/ferry": { chart: null, newChart: chartOf("Ferry planner"), files: {} },
    "/sea/harbour": { chart: chartOf("Harbour"), files: {} },
  };
  memory = new Map();
  const stores = new Map();
  Object.assign(globalThis, {
    localStorage: { getItem: (key) => stores.get(JSON.stringify([herdr.props(), key])) ?? null, setItem: (key, value) => void stores.set(JSON.stringify([herdr.props(), key]), value), removeItem: (key) => void stores.delete(JSON.stringify([herdr.props(), key])) },
    window: { paint_path: () => element("path") },
  });
  [ran, later, told, sounds, copies] = [[], [], [], [], []];
  looks = 0;
  front = true;
  layoutNow = { id: "root", children: [{ id: "tabs-row", children: [{ id: "chartroom-button" }] }, { id: "chartroom", hidden: false }] };
  const space = (id, folder, isActive = false) => ({ id, name: id, folder, machine: null, active: isActive, tabs: [{ id: `${id}-terminal`, active: true }] });
  const list = [space("tide", "/sea/tide", true), space("ferry", "/sea/ferry"), space("harbour", "/sea/harbour")];
  Object.assign(herdr, {
    spaces: () => list, layout: () => layoutNow, theme: () => COLORS, home: () => "/home/me", settings: () => ({ sounds: { enabled: true } }),
    panes: () => list.flatMap((one) => one.tabs.filter((tab) => tab.id.startsWith("chart-")).map((tab) => ({ mod: "chartroom", tab: tab.id }))),
    window: () => ({ active: front }), playSound: (sound) => void sounds.push(sound), notify: (message) => void told.push(message),
    shared: (key) => (memory.has(key) ? JSON.parse(memory.get(key)) : undefined), setShared: (key, value) => void memory.set(key, JSON.stringify(value)),
    run: (name, args) => void ran.push([name, args]),
    nextCommand: () => new Promise((resolve) => (hearing.hear = resolve)),
    exec: async (_command, [, script, , ...args]) => {
      const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
      if (script === FIND_ENDED) {
        looks += 1;
        const lines = [];
        for (let one = 0; one < args.length; one += 2) {
          const [root, file] = args.slice(one, one + 2);
          const record = onDisk(root, file);
          lines.push(file === "progress.json" && disk[root].isDrawing ? "running" : "idle", record ? JSON.stringify(record) : "", disk[root].log ?? "", file === "progress.json" ? (disk[root].chart ?? "").slice(0, 8000) : "");
        }
        return ok(`${lines.join("\n")}\n`);
      }
      const root = Object.keys(disk).find((one) => args[0] === one || args[0]?.startsWith(`${one}/`));
      if (script === FIND_HOME) return ok(`${args.map((folder) => [folder, disk[folder]?.chart || disk[folder]?.progress ? folder : "", disk[folder]?.isDrawing ? "running" : "idle", "", (disk[folder]?.chart ?? "").slice(0, 8000)].join("\n")).join("\n")}\n`);
      if (script === FIND_MAP) {
        const { chart, progress, isDrawing, log = "" } = disk[root] ?? {};
        if (!chart && !progress) return { code: 3, stdout: "", stderr: "" };
        return ok([root, isDrawing ? "running" : "idle", progress ? JSON.stringify(progress) : "", isDrawing ? "" : log, chart ? `chartroom ${chart.length}:${chart.length}` : "none", chart ?? ""].join("\n"));
      }
      if (script === START_DRAW) {
        Object.assign(disk[root], { isDrawing: true, isUpdate: args[2] === "--update", progress: { step: "scan", startedAt: at() } });
        return ok("started\n");
      }
      if (script === START_ASK) {
        const asked = JSON.parse(args[3]);
        disk[root].files[asked.explain ? `explains/${args[2]}.json` : `asks/${args[2]}.json`] = { ...asked, id: args[2], status: "asking", startedAt: at() };
        return ok("started\n");
      }
      if (script === FIND_EXPLAIN) return ok(JSON.stringify(disk[root].files[`explains/${args[1]}.json`] ?? "").replace('""', ""));
      if (script === FIND_ASKS) return ok(Object.entries(disk[root].files).filter(([file]) => file.startsWith("asks/")).map(([, record]) => JSON.stringify(record)).join("\n"));
      if (script.startsWith('cd "$1" && pwd')) return ok("/repo/mods/chartroom\n");
      if (script === COUNT_FILES) return ok("12\n");
      if (script === "rev-parse") return ok();
      return { code: 1, stdout: "", stderr: "" };
    },
  });
  button = start({ button: true });
});
afterEach(async () => {
  for (const { view } of copies) await view.close();
});
afterAll(() => {
  resetHerdr();
  setSystemTime();
  for (const [name, had] of Object.entries({ localStorage: hadStorage, window: hadWindow })) {
    if (had === undefined) delete globalThis[name];
    else globalThis[name] = had;
  }
});

const titles = () => told.map((one) => one.title);

describe("a drawing", () => {
  test("whose panel was closed gives one message when it is done, and the click opens that chart", async () => {
    const side = await open(start(), "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    hide(true);
    await look();
    await look(60);
    expect(told).toEqual([]);
    ended("/sea/tide");
    await look();
    await look();
    expect(told).toEqual([{ title: "The chart of Tide tables is up to date", body: "Click to open it.", level: "success", action: { name: "chartroom.ready-1" } }]);
    expect(sounds).toEqual(["done"]);

    goTo("harbour");
    await clickOn(told[0]);
    expect(ran).toEqual([["layout.show", { id: "chartroom" }]]);
    await draw(side);
    hide(false);
    as(side, () => side.view.render(side.cx));
    expect(side.view.isHome).toBe(true);
    await draw(side);
    expect([side.view.isHome, side.view.folder]).toEqual([false, "/sea/tide"]);
  });

  test("gives no message with its chart in view, beside the terminals or in a tab of its own", async () => {
    const side = await open(start(), "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    ended("/sea/tide");
    await look();
    hide(true);
    const tab = await open(start(TAB("tide", "/sea/tide")), "/sea/tide");
    spaceTab("tide", "chart-1");
    await does(tab, (view, cx) => view.draw(cx, { isFresh: true }));
    ended("/sea/tide");
    await look();
    await look();
    expect([told, sounds, memory.get("chartroom.waiting")]).toEqual([[], [], "[]"]);
  });

  test("that left files undescribed says how many, in its message and above the chart, until an update has them all", async () => {
    const without = (count) => JSON.stringify({ ...JSON.parse(chartOf("Tide tables")), meta: { ...chartFile.meta, repos: [], counts: { undescribed: count } } });
    const side = await open(start(), "/sea/tide");
    const strip = () => as(side, () => wordsIn(side.view.render(side.cx))).filter((words) => /files? ha(s|ve) no description|moved on/.test(words));
    const isLit = () => as(side, () => called(withId(side.view.render(side.cx), "redraw"), "text_color")[0][0]) === COLORS.accent;
    expect([strip(), isLit()]).toEqual([[], false]);

    await does(side, (view, cx) => view.draw(cx));
    await does(side, (view, cx) => view.goHome(cx));
    disk["/sea/tide"].newChart = without(320);
    ended("/sea/tide", { files: 400, kept: 80 });
    await look();
    expect(told.map((one) => one.body)).toEqual(["320 files have no description yet. Update asks for them. Click to open the chart."]);
    await does(side, (view, cx) => view.refresh(cx));
    await open(side, "/sea/tide");
    expect([strip(), isLit()]).toEqual([["320 files have no description yet."], true]);
    side.view.changed = { commits: 2, files: 1 };
    expect(strip()).toEqual(["320 files have no description yet. The code moved on since this chart: 2 commits, 1 file not committed"]);

    as(side, () => click(side.view.render(side.cx), "update-chart", side.cx));
    await settle();
    expect(disk["/sea/tide"].isDrawing).toBe(true);
    expect(strip()).toEqual([]);
    disk["/sea/tide"].newChart = without(0);
    ended("/sea/tide", { files: 400, kept: 400 });
    await does(side, (view, cx) => view.refresh(cx));
    expect([strip(), isLit()]).toEqual([[], false]);
  });

  describe("that is over with its chart in view, says above it", () => {
    const line = ({ view, cx }) => wordsIn(view.render(cx)).filter((words) => /last drawing/.test(words));
    const updating = async () => {
      const side = await open(start(), "/sea/tide");
      await does(side, (view, cx) => view.draw(cx));
      expect(as(side, () => line(side))).toEqual([]);
      return side;
    };
    const over = async (side, more) => {
      Object.assign(disk["/sea/tide"], { isDrawing: false, ...more });
      await does(side, (view, cx) => view.refresh(cx));
      await look(21);
      expect(told).toEqual([]);
      return as(side, () => line(side));
    };

    test("that it was cut off, with what it logged, until the next one", async () => {
      const side = await updating();
      const { startedAt } = disk["/sea/tide"].progress;
      for (const step of ["scan", "parts", "describe", "build"]) expect([step, await over(side, { progress: { step, startedAt } })]).toEqual([step, ["The last drawing ended before it was done."]]);
      expect(await over(side, { log: "out of memory" })).toEqual(["The last drawing ended before it was done: out of memory"]);
      await does(side, (view, cx) => view.draw(cx));
      expect(as(side, () => line(side))).toEqual([]);
      ended("/sea/tide");
      expect(await over(side)).toEqual([]);
    });

    for (const [log, words] of [["", "The last drawing ended before it began."], ["ENOSPC: no space left on device", "The last drawing ended before it began: ENOSPC: no space left on device"]]) {
      test(`that it never began${log && ", with why"}, on every copy, until the next one`, async () => {
        const progress = { step: "done", startedAt: at() };
        setSystemTime(Date.now() + 1000);
        const side = await updating();
        expect(await over(side, { progress, log })).toEqual([words]);
        const other = await open(start(), "/sea/tide");
        expect(as(other, () => line(other))).toEqual([words]);
        await open(other, "/sea/harbour");
        expect(as(other, () => line(other))).toEqual([]);
        await does(side, (view, cx) => view.draw(cx));
        ended("/sea/tide");
        expect(await over(side, { log: "" })).toEqual([]);
      });
    }

    test("nothing when you stopped it", async () => {
      const side = await updating();
      expect(await over(side, { progress: { step: "stopped", startedAt: at() } })).toEqual([]);
    });
  });

  for (const [name, leave] of [
    ["at home", async (tab) => does(tab, (view, cx) => view.goHome(cx))],
    ["on another chart", async (tab) => open(tab, "/sea/harbour")],
    ["behind another tab", async () => spaceTab("tide", "chart-1", false)],
    ["in another space", async () => goTo("ferry")],
  ]) {
    test(`gives a message with the Chartroom ${name}`, async () => {
      hide(true);
      spaceTab("tide", "chart-1");
      const tab = await open(start(TAB("tide", "/sea/tide")), "/sea/tide");
      await does(tab, (view, cx) => view.draw(cx));
      await leave(tab);
      ended("/sea/tide");
      await look();
      expect(titles()).toEqual(["The chart of Tide tables is up to date"]);
      goTo("tide");
      await clickOn(told[0]);
      expect(ran.at(-1)).toEqual(["tab.select", { id: "chart-1" }]);
      await draw(tab);
      expect([tab.view.isHome, tab.view.chart.name]).toEqual([false, "Tide tables"]);
    });
  }

  test("gives a message when the tab in view is another one, or is on another computer's folder of that name", async () => {
    hide(true);
    for (const id of ["tide", "harbour"]) spaceTab(id, `chart-${id}`);
    const tab = await open(start(TAB("tide", "/sea/tide")), "/sea/tide");
    await open(start(TAB("harbour", "/sea/harbour")), "/sea/harbour");
    await does(tab, (view, cx) => view.draw(cx));
    goTo("harbour");
    ended("/sea/tide");
    await look();
    expect(told.length).toBe(1);
    goTo("tide");
    await does(tab, (view, cx) => view.refresh(cx));
    await does(tab, (view, cx) => view.draw(cx, { isFresh: true }));
    tab.view.chartOn = "vps";
    ended("/sea/tide");
    await look();
    expect(told.length).toBe(2);
  });

  describe("with the terminal on a machine that does not answer", () => {
    const awayFrom = async (side) => {
      const { exec } = herdr;
      herdr.exec = async (command, args, options) => (options?.on === "gone" ? Promise.reject(new Error("no route to host")) : exec(command, args, options));
      herdr.spaces().push({ id: "dock", name: "dock", folder: "/srv/dock", machine: "gone", active: false, tabs: [{ id: "dock-terminal", active: true }] });
      goTo("dock");
      await draw(side);
      expect([side.view.chart.name, side.view.place.on]).toEqual(["Tide tables", "gone"]);
    };

    test("gives no message while its chart is in view, and one when it is not", async () => {
      const side = await open(start(), "/sea/tide");
      await awayFrom(side);
      await does(side, (view, cx) => view.draw(cx));
      disk["/sea/tide"].newChart = chartOf("Tide tables, updated");
      ended("/sea/tide");
      await does(side, (view, cx) => view.refresh(cx));
      expect(side.view.chart.name).toBe("Tide tables, updated");
      await look();
      expect([told, sounds, memory.get("chartroom.waiting")]).toEqual([[], [], "[]"]);
      await does(side, (view, cx) => view.draw(cx));
      hide(true);
      ended("/sea/tide");
      await look();
      expect([titles(), sounds]).toEqual([["The chart of Tide tables, updated is up to date"], ["done"]]);
    });

    test("still gives one for an explanation, which that chart does not show then", async () => {
      const side = await open(start(), "/sea/tide");
      await pick(side, null, "n:api");
      await does(side, (view, cx) => view.explainSoon(cx, true));
      await awayFrom(side);
      const [file] = Object.keys(disk["/sea/tide"].files);
      Object.assign(disk["/sea/tide"].files[file], { status: "done", text: "It answers." });
      await look();
      expect(side.view.explanation?.status).not.toBe("done");
      expect(titles()).toEqual(["Your Claude explained Server"]);
    });
  });

  describe("with the same folder on another machine, in a space before it", () => {
    const laptopTab = async () => {
      herdr.spaces().unshift({ id: "laptop", name: "laptop", folder: "/sea/tide", machine: "laptop", active: false, tabs: [{ id: "laptop-terminal", active: true }] });
      const tab = await draw(start({ tab: true, space: "laptop", isDirect: true, project: { folder: "/sea/tide", on: "laptop", label: "laptop" } }));
      spaceTab("laptop", "chart-laptop");
      expect([tab.view.folder, tab.view.chartOn]).toEqual(["/sea/tide", "laptop"]);
      return tab;
    };

    test("gives a message while that one is in view, and opens in the tab that is on its own chart", async () => {
      hide(true);
      const own = await open(start(TAB("harbour", "/sea/harbour")), "/sea/tide");
      spaceTab("harbour", "chart-here");
      await laptopTab();
      await does(own, (view, cx) => view.draw(cx));
      goTo("laptop");
      ended("/sea/tide");
      await look();
      expect(titles()).toEqual(["The chart of Tide tables is up to date"]);
      await clickOn(told[0]);
      expect(ran).toEqual([["space.select", { id: "harbour" }], ["tab.select", { id: "chart-here" }]]);
    });

    test("leaves that tab alone when it has no tab of its own any more", async () => {
      hide(true);
      const own = await open(start(TAB("tide", "/sea/tide")), "/sea/tide");
      spaceTab("tide", "chart-here");
      const tab = await laptopTab();
      await does(own, (view, cx) => view.draw(cx));
      goTo("harbour");
      await own.view.close();
      copies.splice(copies.indexOf(own), 1);
      const tide = herdr.spaces().find((one) => one.id === "tide");
      tide.tabs = [{ id: "tide-terminal", active: true }];
      ended("/sea/tide");
      await look();
      await clickOn(told[0]);
      expect(ran.map(([name, args]) => [name, args.id ?? args.space])).toEqual([["space.select", "tide"], ["tab.new", "tide"]]);
      expect(tab.view.pinned).toMatchObject({ folder: "/sea/tide", on: "laptop" });
    });
  });

  test("opens in the tab that is on its chart already, and in no other", async () => {
    hide(true);
    for (const id of ["tide", "harbour"]) spaceTab(id, `chart-${id}`);
    const tab = await open(start(TAB("tide", "/sea/tide")), "/sea/tide");
    const other = await open(start(TAB("harbour", "/sea/harbour")), "/sea/tide");
    await does(tab, (view, cx) => view.draw(cx));
    await open(tab, "/sea/harbour");
    ended("/sea/tide");
    await look();
    await clickOn(told[0]);
    expect(ran).toEqual([["space.select", { id: "harbour" }], ["tab.select", { id: "chart-harbour" }]]);
    await draw(tab);
    await draw(other);
    expect([tab.view.chart.name, other.view.chart.name]).toEqual(["Harbour", "Tide tables"]);
  });

  test("two at once give one message each, with their own name and their own click", async () => {
    const side = await open(start(), "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    const tab = await open(start(TAB("ferry", "/sea/ferry")), "/sea/ferry");
    spaceTab("ferry", "chart-2");
    await does(tab, (view, cx) => view.draw(cx));
    expect(disk["/sea/ferry"].isDrawing).toBe(true);
    hide(true);
    ended("/sea/tide");
    ended("/sea/ferry");
    await look();
    await look();
    expect(titles()).toEqual(["The chart of Tide tables is up to date", "The chart of Ferry planner is ready"]);
    expect(sounds).toEqual(["done", "done"]);

    spaceTab("ferry", "chart-2", false);
    await does(tab, (view, cx) => view.goHome(cx));
    await clickOn(told[1]);
    expect(ran.slice(-2)).toEqual([["space.select", { id: "ferry" }], ["tab.select", { id: "chart-2" }]]);
    await draw(tab);
    expect([tab.view.isHome, tab.view.chart.name]).toEqual([false, "Ferry planner"]);
    hide(false);
    await clickOn(told[0]);
    await draw(side);
    await draw(tab);
    expect([side.view.chart.name, tab.view.chart.name]).toEqual(["Tide tables", "Ferry planner"]);
  });

  test("that ended early says why, and one you stopped says nothing", async () => {
    const side = await open(start(), "/sea/tide");
    hide(true);
    await does(side, (view, cx) => view.draw(cx));
    ended("/sea/tide", { step: "failed", error: "Claude is out of calls until 3pm. Update goes on where this stopped." });
    await look();
    expect(told).toMatchObject([{ title: "The chart of Tide tables is not finished", body: "Claude is out of calls until 3pm. Update goes on where this stopped.", level: "warning" }]);
    expect(sounds).toEqual(["blocked"]);
    hide(false);
    await draw(side);
    await open(side, "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    hide(true);
    ended("/sea/tide", { step: "stopped" });
    await look();
    await look(60);
    expect([told.length, sounds.length]).toEqual([1, 1]);
  });

  test("that did not start is not waited for", async () => {
    const side = await open(start(), "/sea/tide");
    const { exec } = herdr;
    herdr.exec = async (command, args, options) => (args[1] === START_DRAW ? { code: 4, stdout: "", stderr: "bun is not on the PATH" } : exec(command, args, options));
    await does(side, (view, cx) => view.draw(cx));
    expect(titles()).toEqual(["Chartroom"]);
    expect(memory.has("chartroom.waiting")).toBe(false);
  });
});

describe("while Herdr is not in front", () => {
  const drawnAway = async () => {
    const side = await open(start(), "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    front = false;
    ended("/sea/tide");
    await look();
    await look();
    expect([told, sounds, looks]).toEqual([[], ["done"], 1]);
    return side;
  };

  test("a drawing sounds at once and once, and its message waits until you are back", async () => {
    await drawnAway();
    hide(true);
    front = true;
    await look();
    await look();
    expect(titles()).toEqual(["The chart of Tide tables is up to date"]);
    expect(sounds).toEqual(["done"]);
  });

  test("a chart that is in view when you are back needs no message", async () => {
    await drawnAway();
    front = true;
    await look();
    expect([told, memory.get("chartroom.waiting")]).toEqual([[], "[]"]);
  });

  test("a drawing that ended while Herdr was closed is told by the next one", async () => {
    const side = await open(start(), "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    for (const { view } of copies.splice(0)) await view.close();
    ended("/sea/tide");
    button = start({ button: true });
    hide(true);
    await look(9 * 3600);
    expect(titles()).toEqual(["The chart of Tide tables is up to date"]);
  });
});

test("no sound with Herdr's sounds off", async () => {
  herdr.settings = () => ({ sounds: { enabled: false } });
  const side = await open(start(), "/sea/tide");
  await does(side, (view, cx) => view.draw(cx));
  hide(true);
  ended("/sea/tide");
  await look();
  expect([told.length, sounds]).toEqual([1, []]);
});

describe("an explanation and an answer", () => {
  const SERVER = "n:api";
  const explained = `explains/${explainKey(SERVER)}.json`;
  const done = (file, more = {}) => Object.assign(disk["/sea/tide"].files[file], { status: "done", chart: chartFile.meta.generatedAt ?? null, answer: "It serves the tides.", cards: ["n:site"], ...more });

  test("are told without a sound, and the click opens the chart on their card", async () => {
    const side = await open(start(), "/sea/tide");
    await pick(side, null, SERVER);
    await does(side, (view, cx) => view.explainSoon(cx, true));
    await open(side, "/sea/harbour");
    done(explained);
    await look();
    expect(told).toEqual([{ title: "Your Claude explained Server", body: "On the chart of Tide tables. Click to read it.", level: "success", action: { name: "chartroom.ready-1" } }]);
    expect(sounds).toEqual([]);
    side.view.detailsFolded = true;
    await clickOn(told[0]);
    await draw(side);
    expect(ran).toEqual([]);
    const { view } = side;
    expect([view.chart.name, view.focus, view.selected, view.explanation?.status, view.detailsFolded]).toEqual(["Tide tables", null, SERVER, "done", false]);
    await pick(side, "api", null);
    await draw(side);
    expect([view.focus, view.selected]).toEqual(["api", null]);
  });

  for (const [from, to] of [["the side panel", "the tab"], ["the tab", "the side panel"]]) {
    test(`a question asked in ${from} shows in ${to} on the same chart, and then its answer`, async () => {
      const side = await open(start(), "/sea/tide");
      const tab = await open(start(TAB("tide", "/sea/tide")), "/sea/tide");
      const [asker, other] = from === "the tab" ? [tab, side] : [side, tab];
      spaceTab("tide", "chart-1", asker === tab);
      Object.assign(asker.view.question, { value: () => "Which tides?", set_value() {} });
      await does(asker, (view, cx) => view.ask(cx));
      const seen = () => other.view.asks.map((one) => [one.question, one.status]);
      expect(seen()).toEqual([]);
      hide(asker === side);
      spaceTab("tide", "chart-1", other === tab);
      await look();
      expect(seen()).toEqual([["Which tides?", "asking"]]);
      done(Object.keys(disk["/sea/tide"].files).find((file) => file.startsWith("asks/")));
      await look();
      expect([seen(), told]).toEqual([[["Which tides?", "done"]], []]);
    });
  }

  test("a question that is slow to be written down still shows in the tab that looked before", async () => {
    const side = await open(start(), "/sea/tide");
    const tab = await open(start(TAB("tide", "/sea/tide")), "/sea/tide");
    Object.assign(side.view.question, { value: () => "Which tides?", set_value() {} });
    await does(side, (view, cx) => view.ask(cx));
    const { files } = disk["/sea/tide"];
    const file = Object.keys(files).find((name) => name.startsWith("asks/"));
    const record = files[file];
    delete files[file];
    hide(true);
    spaceTab("tide", "chart-1", true);
    await look();
    expect(tab.view.asks).toEqual([]);
    files[file] = record;
    await look();
    expect(tab.view.asks.map((one) => [one.question, one.status])).toEqual([["Which tides?", "asking"]]);
    done(file);
    await look();
    expect(tab.view.asks.map((one) => one.status)).toEqual(["done"]);
  });

  test("a question about a level opens that level with its answer lit", async () => {
    const side = await open(start(), "/sea/tide");
    await pick(side, "api", null);
    side.view.question.value = () => "What does this part do?";
    await does(side, (view, cx) => view.ask(cx));
    const [file] = Object.keys(disk["/sea/tide"].files);
    await does(side, (view, cx) => view.goHome(cx));
    done(file, { cards: [] });
    await look();
    expect(titles()).toEqual(['Your Claude answered "What does this part do?"']);
    side.view.shownAnswer = null;
    await clickOn(told[0]);
    await draw(side);
    const { view } = side;
    expect([view.isHome, view.focus, view.selected, `asks/${view.shownAnswer}.json`]).toEqual([false, "api", null, file]);
  });

  test("a new tab is opened on the card when the one it was asked in is closed", async () => {
    hide(true);
    spaceTab("tide", "chart-1");
    const tab = await open(start(TAB("tide", "/sea/tide")), "/sea/tide");
    await pick(tab, null, SERVER);
    await does(tab, (view, cx) => view.explainSoon(cx, true));
    await tab.view.close();
    copies.splice(copies.indexOf(tab), 1);
    const [space] = herdr.spaces();
    space.tabs = [{ id: "tide-terminal", active: true }];
    goTo("harbour");
    done(explained);
    await look();
    await clickOn(told[0]);
    const [[, chosen], [name, made]] = ran.slice(-2);
    expect([chosen, name, made.space]).toEqual([{ id: "tide" }, "tab.new", "tide"]);
    const again = start(made.props);
    expect(as(again, () => wordsIn(again.view.render(again.cx)))).not.toContain("Your charts");
    await draw(again);
    expect([again.view.chart.name, again.view.selected, again.view.explanation?.status]).toEqual(["Tide tables", SERVER, "done"]);
  });

  test("say so when they failed, and nothing when you stopped them or look at the chart", async () => {
    const side = await open(start(), "/sea/tide");
    await pick(side, null, SERVER);
    for (const [isHidden, end] of [[true, { status: "stopped" }], [false, {}], [true, { status: "failed", error: "it gave no answer" }]]) {
      hide(false);
      delete disk["/sea/tide"].files[explained];
      await does(side, (view, cx) => view.explainSoon(cx, true));
      hide(isHidden);
      done(explained, end);
      await look();
    }
    expect(told).toMatchObject([{ title: "Your Claude could not explain Server", body: "It gave no answer" }]);
  });

  test("an explanation shows again when you go back to its card", async () => {
    const side = await open(start(), "/sea/tide");
    await pick(side, null, SERVER);
    await does(side, (view, cx) => view.explainSoon(cx, true));
    done(explained);
    await pick(side, "api", null);
    expect(side.view.explanation).toBeNull();
    await does(side, (view, cx) => view.travel(-1, cx));
    expect([side.view.selected, side.view.explanation?.status]).toEqual([SERVER, "done"]);
  });

  test("have no way back from the click to a chart not seen before, and one to where you were on a chart in view", async () => {
    const side = await open(start(), "/sea/tide");
    memory.set("chartroom.targets", JSON.stringify([{ number: 4, kind: "explain", folder: "/sea/harbour", label: "Harbour", card: SERVER, focus: null, ask: null, isTab: false, space: "harbour" }]));
    const { view } = side;
    const goToCard = async () => {
      await clickOn({ action: { name: "chartroom.ready-4" } });
      await draw(side);
      expect([view.chart.name, view.focus, view.selected]).toEqual(["Harbour", null, SERVER]);
    };
    await goToCard();
    expect(view.canTravel(-1)).toBe(false);
    await pick(side, "api", null);
    setSystemTime(Date.now() + 1000);
    await goToCard();
    await does(side, (view, cx) => view.travel(-1, cx));
    expect([view.focus, view.selected]).toEqual(["api", null]);
    await pick(side, null, null);
    setSystemTime(Date.now() + 1000);
    await goToCard();
    await does(side, (view, cx) => view.travel(-1, cx));
    expect([view.focus, view.selected]).toEqual([null, null]);
  });

  test("have no way back to a top level that was only drawn on the way from home, but one to where you left the chart", async () => {
    const side = await draw(start());
    const { view } = side;
    expect([view.isHome, view.chart.name]).toEqual([true, "Tide tables"]);
    const { exec } = herdr;
    const drawn = [];
    herdr.exec = async (...all) => {
      await null;
      as(side, () => view.render(side.cx));
      if (!view.isHome) drawn.push(view.selected);
      return exec(...all);
    };
    await clickServer(side);
    expect(drawn[0]).toBeNull();
    expect([view.selected, view.canTravel(-1)]).toEqual([SERVER, false]);
    await pick(side, "api", null);
    await does(side, (view, cx) => view.goHome(cx));
    await clickServer(side);
    expect(view.selected).toBe(SERVER);
    await does(side, (view, cx) => view.travel(-1, cx));
    expect([view.focus, view.selected]).toEqual(["api", null]);
  });

  test("a click from home on a message clears what was ahead, and leads back to the top level you had gone back to", async () => {
    const side = await draw(await open(start(), "/sea/tide"));
    const { view } = side;
    await pick(side, "site.pages", "f:site/src/pages/port.tsx");
    await does(side, (view, cx) => view.travel(-1, cx));
    expect([view.focus, view.selected, view.canTravel(1)]).toEqual([null, null, true]);
    await does(side, (view, cx) => view.goHome(cx));
    await clickServer(side);
    expect([view.selected, view.canTravel(1), view.canTravel(-1)]).toEqual([SERVER, false, true]);
    await does(side, (view, cx) => view.travel(-1, cx));
    expect([view.focus, view.selected]).toEqual([null, null]);
  });

  test("a click on a message leads back to the top level you were on, also of a chart just opened or left for home", async () => {
    const side = await open(start(), "/sea/tide");
    const { view } = side;
    const backFromServer = async () => {
      await clickServer(side);
      expect(view.selected).toBe(SERVER);
      await does(side, (view, cx) => view.travel(-1, cx));
      return [view.focus, view.selected];
    };
    await draw(side);
    expect(await backFromServer()).toEqual([null, null]);
    await pick(side, "api", null);
    await pick(side, null, null);
    await does(side, (view, cx) => view.goHome(cx));
    expect(await backFromServer()).toEqual([null, null]);
  });

  test("a click on a message after a project without a chart leads to one you had not seen, with no way back", async () => {
    const side = await draw(await open(start(), "/sea/tide"));
    await does(side, (view, cx) => view.pin({ folder: "/sea/ferry", on: null, label: "ferry" }, cx));
    await clickServer(side, { folder: "/sea/harbour", label: "Harbour", space: "harbour" });
    expect([side.view.chart.name, side.view.selected, side.view.canTravel(-1)]).toEqual(["Harbour", SERVER, false]);
  });

  test("a click on a message has no way back to a top level drawn while the level it leads to was worked out", async () => {
    const side = await draw(start());
    const { view } = side;
    const { showLevel } = view;
    view.showLevel = (...all) => {
      showLevel.apply(view, all);
      expect([view.isHome, view.focus]).toEqual([false, null]);
      as(side, () => view.render(side.cx));
    };
    await clickServer(side, { focus: "api", card: null });
    expect([view.focus, view.canTravel(-1)]).toEqual(["api", false]);
  });

  test("a message whose chart could not be read at first leads back to where you went meanwhile", async () => {
    const side = await draw(start());
    const { view } = side;
    const { exec } = herdr;
    let isDown = true;
    herdr.exec = async (...all) => (isDown && all[1][1] === FIND_MAP ? { code: 1, stdout: "", stderr: "no answer" } : exec(...all));
    await clickServer(side);
    expect([view.isHome, view.selected, view.error]).toEqual([false, null, "The chart could not be read: no answer"]);
    await pick(side, "api", null);
    isDown = false;
    await does(side, (view, cx) => view.refresh(cx));
    expect([view.focus, view.selected]).toEqual([null, SERVER]);
    await does(side, (view, cx) => view.travel(-1, cx));
    expect([view.focus, view.selected]).toEqual(["api", null]);
  });

  const ways = {
    home: (side) => does(side, (view, cx) => view.goHome(cx)),
    "another chart": async (side) => draw(await open(side, "/sea/harbour")),
    "a project without a chart": (side) => does(side, (view, cx) => view.pin({ folder: "/sea/ferry", on: null, label: "ferry" }, cx)),
  };
  for (const [name, leave] of Object.entries(ways)) {
    test(`a click on a message from ${name} leads back to a top level you only looked at`, async () => {
      const side = await draw(await open(start(), "/sea/tide"));
      const { view } = side;
      view.pan = { x: 0, y: 25 };
      await leave(side);
      await clickServer(side);
      expect([view.chart.name, view.selected]).toEqual(["Tide tables", SERVER]);
      await does(side, (view, cx) => view.travel(-1, cx));
      expect([view.focus, view.selected, view.pan.y]).toEqual([null, null, 25]);
    });
  }

  const drawnAnew = (change) => {
    const chart = JSON.parse(disk["/sea/tide"].chart);
    disk["/sea/tide"].chart = change(chart) ?? JSON.stringify(chart);
  };

  for (const [name, card, focus, level] of [
    ["a file whose part has another id", "f:api/src/routes/tides.ts", "api.routes", "api.answers"],
    ["a file that moved to another part", "f:api/src/index.ts", "api", "site.kit"],
    ["a part under another one", "n:api.store", "api", "jobs"],
  ]) {
    test(`${name} since opens the level it is on now`, async () => {
      const side = await open(start(), "/sea/tide");
      const { view } = side;
      drawnAnew((chart) => {
        chart.files.find((one) => one.p === "api/src/index.ts").n = "site.kit";
        chart.nodes.find((one) => one.id === "api.store").parent = "jobs";
        return JSON.stringify(chart).replaceAll('"api.routes"', '"api.answers"');
      });
      await does(side, (view, cx) => view.refresh(cx));
      await clickServer(side, { card, focus });
      expect([view.focus, view.selected, view.pickedHere()]).toEqual([level, card, card]);
    });
  }

  test("a card that no longer stands around its level opens that level with nothing picked", async () => {
    const side = await open(start(), "/sea/tide");
    const { view } = side;
    await clickServer(side, { card: "n:site", focus: "api" });
    expect([view.focus, view.selected]).toEqual(["api", "n:site"]);
    await does(side, (view, cx) => view.goHome(cx));
    drawnAnew((chart) => {
      chart.links = [];
    });
    await clickServer(side, { card: "n:site", focus: "api" });
    expect([view.focus, view.selected]).toEqual(["api", null]);
  });

  test("a card that is gone since opens the chart without it", async () => {
    const side = await open(start(), "/sea/tide");
    memory.set("chartroom.targets", JSON.stringify([{ number: 4, kind: "explain", folder: "/sea/tide", label: "Tide tables", card: "f:gone.ts", focus: "gone", ask: null, isTab: false, space: "tide" }]));
    await clickOn({ action: { name: "chartroom.ready-4" } });
    await draw(side);
    expect([side.view.chart.name, side.view.focus, side.view.selected]).toEqual(["Tide tables", null, null]);
  });
});

describe("in a layout without the button", () => {
  test("a hidden button does not count as one", async () => {
    layoutNow.children[0].children[0].hidden = true;
    const side = await open(start(), "/sea/tide");
    copies.shift();
    await does(side, (view, cx) => view.draw(cx));
    await does(side, (view, cx) => view.goHome(cx));
    ended("/sea/tide");
    await look();
    expect(told.length).toBe(1);
  });

  test("the panel and a tab keep the lookout together, with one message", async () => {
    layoutNow.children[0].children = [];
    const side = await open(start(), "/sea/tide");
    const tab = await open(start(TAB("harbour", "/sea/harbour")), "/sea/harbour");
    copies.shift();
    await does(side, (view, cx) => view.draw(cx));
    await open(side, "/sea/harbour");
    ended("/sea/tide");
    await look();
    expect([told.length, sounds.length]).toEqual([1, 1]);
    await clickOn(told[0]);
    await draw(side);
    await draw(tab);
    expect([side.view.chart.name, tab.view.chart.name]).toEqual(["Tide tables", "Harbour"]);
  });

  test("a message with the panel closed shows it, as nothing else hears the click", async () => {
    layoutNow.children[0].children = [];
    const side = await open(start(), "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    hide(true);
    ended("/sea/tide");
    await look();
    expect(told[0].action).toEqual({ name: "layout.show", args: { id: "chartroom" } });
  });
});

describe("the lookout", () => {
  test("looks only while something is on its way, and keeps it when it could not look", async () => {
    await look();
    expect(looks).toBe(0);
    const side = await open(start(), "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    hide(true);
    ended("/sea/tide");
    const { exec } = herdr;
    herdr.exec = async () => {
      throw new Error("no shell");
    };
    await look();
    expect(told).toEqual([]);
    herdr.exec = exec;
    await look();
    expect([looks, told.length]).toEqual([1, 1]);
    await look();
    expect(looks).toBe(1);
  });

  test("waits for a slow look before it looks again", async () => {
    const side = await open(start(), "/sea/tide");
    await does(side, (view, cx) => view.draw(cx));
    let answer;
    const { exec } = herdr;
    herdr.exec = (command, args) => {
      if (args[1] !== FIND_ENDED) return exec(command, args);
      looks += 1;
      return new Promise((resolve) => (answer = resolve));
    };
    await look();
    await look();
    expect(looks).toBe(1);
    answer({ code: 0, stdout: "running\n\n\n\n", stderr: "" });
    await settle();
    await look();
    expect(looks).toBe(2);
  });

  test("ignores other commands, a message from long ago and a click from before the restart", async () => {
    as(button, () => button.view.heardReady("ready-99"));
    as(button, () => button.view.heardReady("already-1"));
    expect(ran).toEqual([]);
    memory.set("chartroom.goal", JSON.stringify({ at: NOW - 60 * 1000, target: { kind: "chart", folder: "/sea/harbour", label: "Harbour" } }));
    const side = await draw(start());
    expect(side.view.isHome).toBe(true);
  });
});
