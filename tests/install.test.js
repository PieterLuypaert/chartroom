import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-app-")));
const json = (path) => JSON.parse(readFileSync(join(home, path), "utf8"));
const put = (path, value) => {
  mkdirSync(join(home, path, ".."), { recursive: true });
  writeFileSync(join(home, path), JSON.stringify(value));
};
put("layouts/mine.json", { id: "root", type: "row", children: [{ id: "work", type: "column", children: [{ id: "tabs", type: "block", size: { px: 30 }, content: { mod: "tabs" } }] }] });
put("shared.json", { layout: "mine" });
put("installed.json", {});
put("keys.json", { global: { "cmd-alt-f": "layout.toggle:chartroom", "cmd-k": "app.palette" } });
mkdirSync(join(home, "mods"));
const bin = join(home, "bin");
const herdrLog = join(home, "herdr-app.log");
mkdirSync(bin);
writeFileSync(join(bin, "herdr-app"), `#!/bin/sh\necho "$@" >> "${herdrLog}"\n`);
chmodSync(join(bin, "herdr-app"), 0o755);
afterAll(() => rmSync(home, { recursive: true, force: true }));

const install = () => {
  const run = Bun.spawnSync(["sh", join(import.meta.dir, "..", "install.sh")], { env: { ...process.env, HERDR_APP_HOME: home, PATH: `${bin}:${process.env.PATH}` } });
  return { code: run.exitCode, out: run.stdout.toString(), err: run.stderr.toString() };
};

describe("install.sh", () => {
  test("binds full size and the panel, moving the key it bound before and leaving the person's own", () => {
    expect(install()).toMatchObject({ code: 0, out: expect.stringContaining("key: cmd-alt-f does chartroom.full (it did layout.toggle:chartroom)") });
    expect(json("keys.json").global).toEqual({ "cmd-alt-f": "chartroom.full", "cmd-alt-shift-f": "layout.toggle:chartroom", "cmd-k": "app.palette" });
    expect(readFileSync(herdrLog, "utf8")).toBe(`check ${home}/mods/chartroom\n`);
  });

  test("puts the panel and the button in the layout", () => {
    const layout = JSON.stringify(json("layouts/mine.json"));
    expect(layout).toContain('"id":"chartroom"');
    expect(layout).toContain('"id":"chartroom-button"');
  });

  test("changes nothing when run again", () => {
    const before = readFileSync(join(home, "keys.json"), "utf8");
    expect(install()).toMatchObject({ code: 0, out: expect.stringContaining("key: cmd-alt-f already does chartroom.full") });
    expect(readFileSync(join(home, "keys.json"), "utf8")).toBe(before);
  });

  test("leaves a key the person bound to something else alone, and says so", () => {
    put("keys.json", { global: { "cmd-alt-f": "app.zoom_in" } });
    expect(install().err).toContain("key: cmd-alt-f does app.zoom_in; bind chartroom.full to a free key");
    expect(json("keys.json").global["cmd-alt-f"]).toBe("app.zoom_in");
  });
});

describe("install.sh on a layout an earlier install set up", () => {
  test("keeps the panel to 600 px, so a laptop keeps room for the terminals", () => {
    put("layouts/mine.json", { id: "root", type: "row", children: [{ id: "work", type: "column", children: [] }, { id: "chartroom", type: "block", hidden: true, size: { px: 900 }, min: 340, max: 960, content: { mod: "chartroom" } }] });
    expect(install().out).toContain("layout: the panel in mine is at most 600 px wide now");
    const panel = json("layouts/mine.json").children.find((one) => one.id === "chartroom");
    expect([panel.max, panel.size.px]).toEqual([600, 460]);
    expect(install().out).toContain("layout: mine has the panel already");
  });
});

// Herdr's own layout `main` as it ships; Herdr's layout.clone writes the copy itself.
const SHIPPED = { id: "root", type: "row", children: [{ id: "work", type: "column", children: [{ id: "tabs", type: "block", size: { px: 30 }, content: { mod: "tabs" } }] }] };
const homes = [];
afterAll(() => homes.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function freshHome({ keys = null, name = "main", layout = SHIPPED, isShipped = true } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-fresh-")));
  homes.push(dir);
  const write = (path, value) => {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), JSON.stringify(value));
  };
  write(`app/layouts/${name}.json`, layout);
  write("app/installed.json", isShipped ? { [`layout:${name}`]: { json: "1" } } : {});
  write("app/shared.json", { layout: name });
  if (keys) write("app/keys.json", keys);
  mkdirSync(join(dir, "app", "mods"));
  return dir;
}

function fakeHerdr(dir) {
  const log = join(dir, "herdr-app.log");
  writeFileSync(join(dir, "herdr-app"), `#!/bin/sh
echo "$@" >> "${log}"
case "$1" in
  status) [ "$FAKE_HERDR_OPEN" = 1 ] || exit 2 ;;
  do) if [ "$2" = layout.clone ]; then
        from=$(echo "$3" | jq -r .name); to=$(echo "$3" | jq -r .as)
        cp "$HERDR_APP_HOME/layouts/$from.json" "$HERDR_APP_HOME/layouts/$to.json"
      fi ;;
esac
`);
  chmodSync(join(dir, "herdr-app"), 0o755);
  return log;
}

function installFresh(dir, { isOpen = true, isLocalBin = false } = {}) {
  const bare = process.env.PATH.split(":").filter((folder) => !existsSync(join(folder, "herdr-app")) && !existsSync(join(folder, "claude")));
  const bin = join(dir, isLocalBin ? "home/.local/bin" : "bin");
  mkdirSync(bin, { recursive: true });
  const log = fakeHerdr(bin);
  rmSync(log, { force: true });
  const run = Bun.spawnSync(["sh", join(import.meta.dir, "..", "install.sh")], {
    env: { ...process.env, HOME: join(dir, "home"), HERDR_APP_HOME: join(dir, "app"), FAKE_HERDR_OPEN: isOpen ? "1" : "", PATH: [...(isLocalBin ? [] : [bin]), ...bare].join(":") },
  });
  return { code: run.exitCode, out: run.stdout.toString(), err: run.stderr.toString(), log: existsSync(log) ? readFileSync(log, "utf8") : "" };
}
const appJson = (dir, path) => JSON.parse(readFileSync(join(dir, "app", path), "utf8"));

describe("install.sh in a fresh Herdr home", () => {
  test("puts the Chartroom into a copy of Herdr's own layout, made and shown while the app is open", () => {
    const dir = freshHome();
    const run = installFresh(dir);
    expect(run).toMatchObject({ code: 0, out: expect.stringContaining("the Chartroom goes into a copy, main-chart, shown now") });
    expect(run.log).toContain('do layout.clone {"name":"main","as":"main-chart"}');
    const copy = JSON.stringify(appJson(dir, "layouts/main-chart.json"));
    expect(copy).toContain('"id":"chartroom"');
    expect(copy).toContain('"id":"chartroom-button"');
    expect(appJson(dir, "layouts/main.json")).toEqual(SHIPPED);
  });

  test("shows the copy an earlier install made rather than copying again", () => {
    const dir = freshHome();
    installFresh(dir);
    const again = installFresh(dir);
    expect(again).toMatchObject({ code: 0, out: expect.stringContaining("showing main-chart, the copy an earlier install made") });
    expect(again.log).toContain('do layout.switch {"name":"main-chart"}');
    expect(again.log).not.toContain("layout.clone");
  });

  test("makes keys.json when there is none, and keeps no backup of it", () => {
    const dir = freshHome();
    const run = installFresh(dir);
    expect(appJson(dir, "keys.json").global).toEqual({ "cmd-alt-f": "chartroom.full", "cmd-alt-shift-f": "layout.toggle:chartroom" });
    expect(readdirSync(join(dir, "app")).filter((name) => name.startsWith("keys.json.backup"))).toEqual([]);
    expect(run.out).not.toContain("was kept as keys.json.backup");
  });

  test("takes an empty keys.json for none", () => {
    for (const text of ["", " \n"]) {
      const dir = freshHome({ keys: {} });
      writeFileSync(join(dir, "app", "keys.json"), text);
      const run = installFresh(dir);
      expect(appJson(dir, "keys.json").global).toEqual({ "cmd-alt-f": "chartroom.full", "cmd-alt-shift-f": "layout.toggle:chartroom" });
      expect(run.out).not.toContain("was kept as keys.json.backup");
    }
  });

  test("puts the keys in the file that keys.json is a link to, and leaves the link", () => {
    const own = { global: { "cmd-k": "app.palette" } };
    for (const [to, there] of [["../dotfiles/herdr.json", own], ["../dotfiles/herdr.json", null], ["/dotfiles/herdr.json", own]]) {
      const dir = freshHome();
      const [link, target] = [join(dir, "app", "keys.json"), join(dir, "dotfiles", "herdr.json")];
      mkdirSync(join(dir, "dotfiles"));
      if (there) writeFileSync(target, JSON.stringify(there));
      symlinkSync(to.startsWith("/") ? target : to, link);
      expect(installFresh(dir).code).toBe(0);
      expect(lstatSync(link).isSymbolicLink()).toBe(true);
      expect(JSON.parse(readFileSync(target, "utf8")).global).toEqual({ ...there?.global, "cmd-alt-f": "chartroom.full", "cmd-alt-shift-f": "layout.toggle:chartroom" });
      expect(readdirSync(join(dir, "dotfiles"))).toEqual(["herdr.json"]);
      expect(readdirSync(join(dir, "app")).filter((name) => name.startsWith("keys.json.backup"))).toHaveLength(there ? 1 : 0);
    }
  });

  test("still keeps a backup of keys.json the person had", () => {
    const dir = freshHome({ keys: { global: { "cmd-k": "app.palette" } } });
    expect(installFresh(dir).out).toContain("key: keys.json was kept as keys.json.backup-");
    expect(appJson(dir, "keys.json").global["cmd-k"]).toBe("app.palette");
  });

  test("changes nothing and says to open the app when Herdr's own layout is shown and the app is closed", () => {
    const dir = freshHome();
    const run = installFresh(dir, { isOpen: false });
    expect(run.code).toBe(1);
    expect(run.err).toContain("Open the Herdr app and run this again: it makes the copy and shows it.");
    expect(existsSync(join(dir, "app", "mods", "chartroom"))).toBe(false);
    expect(existsSync(join(dir, "app", "keys.json"))).toBe(false);
  });

  test("finds herdr-app in ~/.local/bin when the PATH lacks it, and warns when there is no claude", () => {
    const dir = freshHome();
    const run = installFresh(dir, { isLocalBin: true });
    expect(run.code).toBe(0);
    expect(run.log).toContain(`check ${join(dir, "app")}/mods/chartroom`);
    expect(run.err).toContain("install: no claude on the PATH: drawing a chart needs the Claude Code CLI, logged in");
  });
});

// Herdr's own terminals and win98 layouts as they ship.
const TERMINALS = {
  id: "root", type: "column", theme: "ink", titlebar: "none", traffic_lights: [14, 14], padding: 8, gap: 6, background: "surface",
  children: [{ id: "tabs", type: "block", size: { px: 38 }, window_drag: true, content: { mod: "terminals-bar" } }, { id: "main", type: "block", content: { tab: "active" } }],
};
const DESKTOP = { id: "root", type: "column", theme: "paper", children: [{ id: "screen", type: "row", children: [] }, { id: "taskbar", type: "block", size: { px: 40 }, content: { mod: "win98" } }] };

describe("install.sh on a layout whose root is not a row", () => {
  test("puts the window in a row with the panel beside it, the layout's settings kept on the root", () => {
    const dir = freshHome({ name: "terminals", layout: TERMINALS });
    expect(installFresh(dir)).toMatchObject({ code: 0, out: expect.stringContaining("a copy, terminals-chart, shown now") });
    const copy = appJson(dir, "layouts/terminals-chart.json");
    expect(copy).toMatchObject({ id: "root", type: "row", theme: "ink", titlebar: "none", traffic_lights: [14, 14], padding: 8, background: "surface" });
    expect(copy.gap).toBeUndefined();
    expect(copy.children.map((one) => one.id)).toEqual(["chartroom-wrap", "chartroom"]);
    expect(copy.children[0]).toMatchObject({ type: "column", gap: 6, size: { weight: 1 } });
    expect(copy.children[0].children.map((one) => one.id)).toEqual(["tabs-row", "main"]);
    expect(copy.children[0].children[0].children.map((one) => one.id)).toEqual(["tabs", "chartroom-button"]);
    expect(copy.children[1]).toMatchObject({ hidden: true, content: { mod: "chartroom" } });
    expect(appJson(dir, "layouts/terminals.json")).toEqual(TERMINALS);
  });

  test("gives a layout with no tab bar the panel without the button, and says so", () => {
    const dir = freshHome({ name: "desktop", layout: DESKTOP, isShipped: false });
    const run = installFresh(dir);
    expect(run.code).toBe(0);
    expect(run.err).toContain("layout: desktop has no tab bar");
    expect(run.err).toContain('To add it yourself, put this block at the end of your tab bar\'s row: {"id": "chartroom-button"');
    const layout = JSON.stringify(appJson(dir, "layouts/desktop.json"));
    expect(layout).toContain('"id":"chartroom"');
    expect(layout).not.toContain('"id":"chartroom-button"');
  });

  test("changes nothing when the layout cannot take the Chartroom, not even a copy", () => {
    const dir = freshHome({ name: "odd", layout: [] });
    const run = installFresh(dir);
    expect(run.code).toBe(1);
    expect(run.err).toContain("the Chartroom cannot go into odd: it is not a layout: its root has no id");
    expect(run.log).not.toContain("layout.clone");
    expect(existsSync(join(dir, "app", "mods", "chartroom"))).toBe(false);
    expect(existsSync(join(dir, "app", "keys.json"))).toBe(false);
  });
});

const tabBar = (id, mod = "tabs") => ({ id, type: "block", size: { px: 30 }, content: { mod } });
const ownLayout = (...bars) => ({ id: "root", type: "row", children: [{ id: "work", type: "column", children: [...bars, { id: "panes", type: "block", content: { tab: "active" } }] }] });
const rowsOf = (layout) => JSON.stringify(layout).match(/"id":"tabs-row"/g)?.length ?? 0;

describe("install.sh finding the tab bar", () => {
  test("finds it by the mod that draws it, whatever its id", () => {
    const dir = freshHome({ name: "mine", layout: ownLayout(tabBar("top-bar")), isShipped: false });
    expect(installFresh(dir).code).toBe(0);
    const work = appJson(dir, "layouts/mine.json").children[0];
    expect(work.children[0]).toMatchObject({ id: "tabs-row", size: { px: 30 } });
    expect(work.children[0].children.map((one) => one.id)).toEqual(["top-bar", "chartroom-button"]);
  });

  test("puts the button in one tab bar only, the one called tabs first", () => {
    const dir = freshHome({ name: "mine", layout: ownLayout(tabBar("top-bar"), tabBar("tabs", "terminals-bar")), isShipped: false });
    installFresh(dir);
    const layout = appJson(dir, "layouts/mine.json");
    expect(rowsOf(layout)).toBe(1);
    expect(layout.children[0].children[1].children.map((one) => one.id)).toEqual(["tabs", "chartroom-button"]);
  });
});
