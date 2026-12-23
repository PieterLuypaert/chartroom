import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { editorArgv, editorFrom, opensWindow, placeFor } from "../mods/chartroom/editor.js";
import { FIND_EDITOR } from "../mods/chartroom/find.js";
import { herdr, resetHerdr } from "./fake-herdr.js";

const { Editing } = await import("../mods/chartroom/editing.js");

const dir = mkdtempSync(join(tmpdir(), "chartroom editor "));
afterAll(() => rmSync(dir, { recursive: true }));

function program(name, body) {
  const path = join(dir, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

const printed = (argv, env = {}) => Bun.spawnSync(argv, { env: { ...process.env, ...env } }).stdout.toString();

describe("editorArgv", () => {
  const echo = program("echo-args", 'for one in "$@"; do echo "[$one]"; done');
  const given = (editor, path, line) => printed(editorArgv({ editor, path, line })).trim().split("\n");

  test("opens the file, at the line when there is one, a path with spaces and quotes in one piece", () => {
    const path = `/tide tables/it's "here"/$HOME.ts`;
    expect(given(`"${echo}"`, path)).toEqual([`[${path}]`]);
    expect(given(`"${echo}"`, path, 12)).toEqual(["[+12]", `[${path}]`]);
  });

  test("keeps the editor's own options", () => {
    expect(given(`"${echo}" -u 'NO NE' -w`, "/a.ts", 3)).toEqual(["[-u]", "[NO NE]", "[-w]", "[+3]", "[/a.ts]"]);
  });

  test("gives an editor with a window of its own the line its own way, and does not wait for it", () => {
    const command = (editor, line) => editorArgv({ editor, path: "/a b.ts", line }).slice(2);
    expect(command("code", 12)).toEqual(['code "$@"', "code", "-g", "/a b.ts:12"]);
    expect(command("code -w")).toEqual(['code "$@"', "code", "/a b.ts"]);
    expect(command("cursor --wait --new-window", 4)).toEqual(['cursor --new-window "$@"', "cursor", "-g", "/a b.ts:4"]);
    expect(command("zed --wait", 7)).toEqual(['zed "$@"', "zed", "/a b.ts:7"]);
  });
});

test("opensWindow knows the program behind a path, quotes and options", () => {
  expect(["code", "/usr/local/bin/code -w", '"/Applications/Visual Studio Code.app/bin/code" -w', "cursor", "zed"].map(opensWindow)).toEqual([true, true, true, true, true]);
  expect(["vi", "nvim", "emacs -nw", "/opt/code/bin/vim", "vscode-like", ""].map(opensWindow)).toEqual([false, false, false, false, false, false]);
});

describe("the editor asked for", () => {
  const file = join(dir, "a file.ts");
  writeFileSync(file, "");
  const shell = program("shell", '[ "$1" = "-ilc" ] || exit 9\necho "Welcome aboard"\n[ -z "$SET_VISUAL" ] || export VISUAL="$SET_VISUAL"\n[ -z "$SET_EDITOR" ] || export EDITOR="$SET_EDITOR"\nsh -c "$2"\necho "Bye"');
  const asked = (env) => editorFrom(printed(["sh", "-c", FIND_EDITOR, "editor", file], { SHELL: shell, VISUAL: undefined, EDITOR: undefined, ...env }));

  test("is $VISUAL, else $EDITOR, else vi, as the login shell sets them", () => {
    expect(asked({ SET_VISUAL: "code -w", SET_EDITOR: "nano" })).toBe("code -w");
    expect(asked({ SET_EDITOR: "nano" })).toBe("nano");
    expect(asked({ VISUAL: "", SET_EDITOR: "nano" })).toBe("nano");
    expect(asked({})).toBe("vi");
  });

  test("is vi when the shell cannot say", () => {
    expect(asked({ SHELL: join(dir, "no-such-shell") })).toBe("vi");
    expect(editorFrom("")).toBe("vi");
  });

  test("is not looked for when the file is gone", () => {
    const run = Bun.spawnSync(["sh", "-c", FIND_EDITOR, "editor", join(dir, "gone.ts")], { env: { ...process.env, SHELL: shell } });
    expect([run.exitCode, run.stdout.toString()]).toEqual([3, ""]);
  });
});

describe("placeFor", () => {
  const here = { id: "1", folder: "/tide", machine: null, active: true };
  const there = { id: "box/1", folder: "/srv/other", machine: "box", active: false };
  const same = { id: "box/2", folder: "/srv/tide", machine: "box", active: false };
  const active = (space) => ({ ...space, active: true });
  const idle = (space) => ({ ...space, active: false });

  test("is beside the focused pane on this computer, or a tab when that is no pane", () => {
    expect(placeFor({ on: null, folder: "/tide", spaces: [here, there], isBlockFocused: false })).toEqual({ place: "right" });
    expect(placeFor({ on: null, folder: "/tide", spaces: [here, there], isBlockFocused: true })).toEqual({ place: "tab" });
  });

  test("is a space of the machine the project is on: the project's own, else the one shown, else any", () => {
    expect(placeFor({ on: "box", folder: "/srv/tide", spaces: [here, there, same] })).toEqual({ space: "box/2" });
    expect(placeFor({ on: "box", folder: "/srv/new", spaces: [idle(here), there, active(same)] })).toEqual({ space: "box/2" });
    expect(placeFor({ on: "box", folder: "/srv/new", spaces: [here, there, same] })).toEqual({ space: "box/1" });
    expect(placeFor({ on: null, folder: "/tide", spaces: [idle(here), active(there)] })).toEqual({ space: "1" });
  });

  test("is nowhere without a space on that machine", () => {
    expect(placeFor({ on: "gone", folder: "/srv/tide", spaces: [here, there] })).toBeNull();
    expect(placeFor({ on: null, folder: "/tide", spaces: [active(there)] })).toBeNull();
  });
});

describe("opening a file", () => {
  let fake;
  const file = { kind: "file", path: "api/a b.ts", label: "A" };
  let panel;
  let work;
  const cx = { spawn: (task) => (work = task(cx)), notify() {} };

  beforeEach(() => {
    fake = { runs: [], execs: [], spaces: [{ id: "1", folder: "/tide", machine: null, active: true }], editor: "nvim", found: 0, started: { code: 0, stdout: "", stderr: "" } };
    herdr.spaces = () => fake.spaces;
    herdr.focused = () => ({ pane: "p1" });
    herdr.run = (...asked) => fake.runs.push(asked);
    herdr.exec = async (command, args, options) => {
      fake.execs.push([command, args, options]);
      if (args[1] !== FIND_EDITOR) return fake.started;
      if (fake.found instanceof Error) throw fake.found;
      return { code: fake.found, stdout: `chartroom:visual\n${fake.editor}\nchartroom:editor\nchartroom:end\n`, stderr: "" };
    };
    work = null;
    panel = Object.assign(new Editing(), { folder: "/tide", place: { cwd: "/tide", on: null }, isOpeningFile: false, notes: [] });
    panel.noteFor = (words) => panel.notes.push(words);
  });

  afterAll(resetHerdr);

  const open = async (card, line = null) => {
    panel.openFile(card, line, cx);
    await work;
  };

  test("starts the editor beside the chart, in the project's folder", async () => {
    await open(file, 4);
    expect(fake.runs).toEqual([["terminal.open", { place: "right", name: "a b.ts", folder: "/tide", argv: ["sh", "-c", 'nvim "$@"', "nvim", "+4", "/tide/api/a b.ts"] }]]);
    expect(panel.notes).toEqual([]);
  });

  test("starts an editor with its own window without a terminal", async () => {
    fake.editor = "code -w";
    await open(file, 4);
    expect(fake.runs).toEqual([]);
    expect(fake.execs.at(-1)).toEqual(["sh", ["-c", 'code "$@"', "code", "-g", "/tide/api/a b.ts:4"], { cwd: "/tide" }]);
  });

  test("on another machine looks there, and opens a tab of its space, in vi when the editor needs a window", async () => {
    fake.spaces.push({ id: "box/1", folder: "/srv/tide", machine: "box", active: false });
    Object.assign(panel, { folder: "/srv/tide", place: { cwd: "/srv/tide", on: "box" } });
    fake.editor = "code";
    await open(file, 4);
    expect(fake.execs.map(([, , options]) => options)).toEqual([{ on: "box" }]);
    expect(fake.runs).toEqual([["tab.new", { space: "box/1", name: "a b.ts", folder: "/srv/tide", argv: ["sh", "-c", 'vi "$@"', "vi", "+4", "/srv/tide/api/a b.ts"] }]]);
  });

  test("says so when the file is gone, the machine is away or the editor will not start", async () => {
    fake.found = 3;
    await open(file);
    fake.found = new Error("box is unreachable");
    await open(file);
    Object.assign(fake, { found: 0, editor: "code", started: { code: 127, stdout: "", stderr: "code: not found\n" } });
    await open(file);
    expect(panel.notes).toEqual(["api/a b.ts is gone since this chart was drawn", "api/a b.ts could not be opened: box is unreachable", "api/a b.ts could not be opened: code: not found"]);
    expect(fake.runs).toEqual([]);
  });

  test("opens once while the key is held, and again after", async () => {
    panel.openFile(file, null, cx);
    const first = work;
    panel.openFile(file, null, cx);
    expect(work).toBe(first);
    await first;
    expect(fake.runs.length).toBe(1);
    await open(file);
    expect(fake.runs.length).toBe(2);
  });

  test("does nothing without a file card, a chart's folder or a place to open it", async () => {
    await open({ kind: "service", part: "api" });
    await open(null);
    panel.folder = null;
    await open(file);
    Object.assign(panel, { folder: "/srv/tide", place: { cwd: "/srv/tide", on: "gone" } });
    await open(file);
    expect([fake.execs, fake.runs, panel.editorPlace()]).toEqual([[], [], null]);
  });
});
