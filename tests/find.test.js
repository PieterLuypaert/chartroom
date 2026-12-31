import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asksFor, asksFrom, CHANGED, changedFrom, chartedFrom, chartInParts, END_ASK, endedFrom, FIND_ASKS, FIND_CHARTS, FIND_ENDED, FIND_EXPLAIN, FIND_HOME, FIND_MAP, fromScratchWords, homeFrom, INLINE_BYTES, SAME_ROOT, mapFrom, START_ASK, START_DRAW, STOP_ASK, STOP_DRAW, WHY_NOT_ASKED } from "../mods/chartroom/find.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-")));
const write = (path, text) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};
const project = (name, files) => {
  const dir = join(home, "code", name);
  for (const [path, text] of Object.entries(files)) write(join(dir, path), text);
  mkdirSync(join(dir, "src", "deep"), { recursive: true });
  return dir;
};
const sleeper = join(home, "stand-in", "draw", "draw.js");
write(sleeper, "setTimeout(() => {}, 60000);");
const recorder = join(home, "recorder", "draw", "draw.js");
write(recorder, 'import { writeFileSync } from "node:fs"; writeFileSync(process.argv[2] + "/.chartroom/pid", String(process.pid)); writeFileSync(process.argv[2] + "/.chartroom/args", process.argv.slice(2).join(" ")); setTimeout(() => {}, 60000);');
const drawer = Bun.spawn(["bun", sleeper]);
afterAll(() => {
  drawer.kill();
  rmSync(home, { recursive: true, force: true });
});

const mapped = project("tide-tables", { ".chartroom/chart.json": '{"schema":"chartroom/chart@1"}' });
const drawing = project("harbour", {
  ".chartroom/chart.json": '{"schema":"chartroom/chart@1"}',
  ".chartroom/progress.json": '{\n"step": "describe",\n"done": 3\n}',
  ".chartroom/pid": String(drawer.pid),
  ".chartroom/draw.log": "scanning\n"
});
const failed = project("lighthouse", { ".chartroom/progress.json": '{"step":"failed","error":"no claude"}', ".chartroom/draw.log": "line one\nNot logged in\n" });
const stale = project("pier", { ".chartroom/chart.json": '{"schema":"chartroom/chart@1"}', ".chartroom/pid": String(process.pid) });
const bare = project("dock", {});
write(join(home, "code", ".chartroom", "progress.json"), '{"step":"failed"}');
write(join(home, ".chartroom", "chart.json"), '{"schema":"chartroom/chart@1"}');

const sh = (script, ...args) => {
  const run = Bun.spawnSync(["sh", "-c", script, "find", ...args], { env: { HOME: home, PATH: process.env.PATH } });
  return { code: run.exitCode, stdout: run.stdout.toString(), stderr: run.stderr.toString() };
};
const found = (folder) => mapFrom(sh(FIND_MAP, folder).stdout);

describe("FIND_MAP", () => {
  test("finds the chart from a folder deep inside the project, with no drawing", () => {
    expect(found(join(mapped, "src", "deep"))).toEqual({ folder: mapped, isDrawing: false, progress: null, log: "", kind: "chartroom", stamp: expect.stringMatching(/^30:\d+$/), size: 30, text: '{"schema":"chartroom/chart@1"}' });
  });

  test("tells a running drawing and how far it is", () => {
    expect(found(drawing)).toMatchObject({ folder: drawing, isDrawing: true, progress: { step: "describe", done: 3 }, log: "", kind: "chartroom", text: '{"schema":"chartroom/chart@1"}' });
  });

  test("tells a drawing that ended without a chart, with the end of its log", () => {
    expect(found(failed)).toMatchObject({ folder: failed, isDrawing: false, progress: { step: "failed" }, log: "line one Not logged in", kind: "none", stamp: null, text: "" });
  });

  test("does not take a pid another program runs for a drawing", () => {
    expect(found(stale).isDrawing).toBe(false);
  });

  test("does not hand a project to a folder above it that has only a failed drawing", () => {
    expect(sh(FIND_MAP, bare).code).toBe(3);
  });
});

describe("SAME_ROOT", () => {
  const repo = project("shipyard/dock-api", {});
  const other = project("shipyard/dock-web", {});
  for (const one of [repo, other]) Bun.spawnSync(["git", "init", "-q", one]);
  const isSame = (from, to) => sh(SAME_ROOT, from, to).code === 0;

  test("holds for the repository around a folder, and for two folders of one repository", () => {
    expect(isSame(join(repo, "src", "deep"), repo)).toBe(true);
    expect(isSame(join(repo, "src", "deep"), join(repo, "src"))).toBe(true);
  });

  test("does not hold for a folder of repositories, for another repository, or without git", () => {
    expect(isSame(repo, join(home, "code", "shipyard"))).toBe(false);
    expect(isSame(repo, other)).toBe(false);
    expect(isSame(join(bare, "src"), bare)).toBe(false);
    expect(isSame(bare, bare)).toBe(true);
  });

  test("does not hold for two folders without git in a home folder that is a repository", () => {
    const dotfiles = join(home, "owner");
    for (const path of ["shop/a.ts", "tides/b.ts"]) write(join(dotfiles, path), "x");
    Bun.spawnSync(["git", "init", "-q", dotfiles]);
    const same = (from, to) => Bun.spawnSync(["sh", "-c", SAME_ROOT, "same", join(dotfiles, from), join(dotfiles, to)], { env: { HOME: dotfiles, PATH: process.env.PATH } }).exitCode;
    expect([same("shop", "tides"), same("shop", "shop")]).toEqual([1, 0]);
  });
});

describe("a chart bigger than one exec hands back", () => {
  // Herdr hands back at most 8 MiB of a program's output.
  const text = `{"schema":"chartroom/chart@1","files":[${Array.from({ length: 400000 }, (_, index) => `{"p":"src/file-${index}.ts","d":"What file ${index} does."}`).join(",")}]}`;
  const big = project("armada", { ".chartroom/chart.json": text });
  const runHere = async (args) => {
    const run = Bun.spawnSync(args, { env: { HOME: home, PATH: process.env.PATH } });
    if (run.exitCode !== 0) throw new Error(run.stderr.toString());
    return run.stdout.toString();
  };

  test("FIND_MAP says how big it is and when it was written, and leaves the chart out", () => {
    expect(text.length).toBeGreaterThan(INLINE_BYTES * 2);
    expect(found(big)).toMatchObject({ folder: big, kind: "chartroom", stamp: expect.stringMatching(new RegExp(`^${text.length}:\\d+$`)), size: text.length, text: null });
  });

  test("chartInParts reads it whole, a part at a time", async () => {
    const { stamp, size } = found(big);
    expect(await chartInParts(runHere, big, stamp, size)).toBe(text);
  });

  test("chartInParts gives up on a chart written again while it is read", async () => {
    expect(await chartInParts(runHere, big, "1:1", text.length)).toBeNull();
  });

  test("chartInParts refuses a big chart written before it was written in ASCII, rather than read it again and again", async () => {
    const old = project("galleon", { ".chartroom/chart.json": `{"name":"Café"}${" ".repeat(INLINE_BYTES)}` });
    const { stamp, size } = found(old);
    await expect(chartInParts(runHere, old, stamp, size)).rejects.toThrow("update it");
  });
});

describe("FIND_CHARTS", () => {
  test("says for each folder where its chart is, if anywhere", () => {
    const charted = chartedFrom(sh(FIND_CHARTS, join(mapped, "src"), drawing, failed, bare).stdout);
    expect([...charted]).toEqual([[join(mapped, "src"), mapped], [drawing, drawing], [failed, null], [bare, null]]);
  });
});

describe("FIND_HOME", () => {
  const meta = { generatedAt: "2026-12-20T10:00:00.000Z", counts: { files: 312 } };
  const about = { name: "Tide \"tables\"", summary: "Shows the tides,\n and says \"nodes\":[ now and then." };
  const whole = project("harbour-light", { ".chartroom/chart.json": `${JSON.stringify({ schema: "chartroom/chart@1", meta, project: about, nodes: [{ id: "a", summary: "x".repeat(20000) }] })}\n`, ".chartroom/progress.json": '{\n"step":"done"\n}' });

  test("says of each folder which project it is in, and what its chart is about", () => {
    const home = homeFrom(sh(FIND_HOME, join(whole, "src"), drawing, bare, join(whole, "gone", "deep")).stdout);
    expect([...home.keys()]).toEqual([join(whole, "src"), drawing, bare, join(whole, "gone", "deep")]);
    expect(home.get(join(whole, "src"))).toEqual({ root: whole, isDrawing: false, hasChart: true, progress: { step: "done" }, ...about, files: 312, drawnAt: meta.generatedAt });
    expect(home.get(drawing)).toMatchObject({ root: drawing, isDrawing: true, hasChart: true });
    expect(home.get(bare)).toEqual({ root: null, isDrawing: false, hasChart: false, progress: null });
    expect(home.get(join(whole, "gone", "deep"))).toMatchObject({ root: whole });
  });

  test("knows a project whose first drawing stopped", () => {
    expect(homeFrom(sh(FIND_HOME, failed).stdout).get(failed)).toMatchObject({ root: failed, hasChart: false, progress: { step: "failed" } });
  });
});

describe("FIND_ENDED", () => {
  const look = (...asked) => endedFrom(sh(FIND_ENDED, ...asked.flatMap(({ folder, file }) => [folder, file])).stdout, asked);
  const file = "progress.json";

  test("says of each drawing whether it runs, how far it came, the end of its log and the chart's name", () => {
    const named = project("sea wall's", { ".chartroom/chart.json": '{"schema":"chartroom/chart@1","meta":{},"project":{"name":"Sea wall"},"nodes":[]}', ".chartroom/progress.json": '{\n"step": "done"\n}' });
    expect(look({ folder: drawing, file }, { folder: failed, file }, { folder: named, file }, { folder: bare, file }, { folder: join(home, "sunk"), file })).toEqual([
      { state: "running", record: { step: "describe", done: 3 }, log: "scanning", name: null },
      { state: "idle", record: { step: "failed", error: "no claude" }, log: "line one Not logged in", name: null },
      { state: "idle", record: { step: "done" }, log: "", name: "Sea wall" },
      { state: "idle", record: null, log: "", name: null },
      { state: "gone", record: null, log: "", name: null },
    ]);
  });

  test("reads an answer and an explanation, also in a project that is being drawn", () => {
    write(join(drawing, ".chartroom", "asks", "17.json"), '{\n"status": "done"\n}\n');
    expect(look({ folder: drawing, file: "asks/17.json" }, { folder: drawing, file: "explains/0a.json" })).toEqual([
      { state: "idle", record: { status: "done" }, log: "", name: null },
      { state: "idle", record: null, log: "", name: null },
    ]);
  });
});

describe("START_DRAW and STOP_DRAW", () => {
  test("start a drawing in the background in the project's folder, and stop it", async () => {
    expect(sh(START_DRAW, bare, recorder, "--update")).toMatchObject({ code: 0, stdout: "started\n" });
    for (let tries = 0; tries < 50 && !existsSync(join(bare, ".chartroom", "args")); tries += 1) await Bun.sleep(100);
    expect(readFileSync(join(bare, ".chartroom", "args"), "utf8")).toBe(`${bare} --update`);
    expect(found(bare).isDrawing).toBe(true);
    expect(sh(START_DRAW, bare, recorder, "")).toMatchObject({ code: 4, stderr: "a drawing runs here already\n" });
    expect(sh(STOP_DRAW, bare).code).toBe(0);
    for (let tries = 0; tries < 50 && found(bare).isDrawing; tries += 1) await Bun.sleep(100);
    expect(found(bare).isDrawing).toBe(false);
  });

  test("say why a drawing does not start", () => {
    expect(sh(START_DRAW, home, recorder, "")).toMatchObject({ code: 4, stderr: "the home folder is not a project: pick one\n" });
    expect(sh(START_DRAW, mapped, join(home, "gone.js"), "")).toMatchObject({ code: 4, stderr: `there is no ${join(home, "gone.js")}: run install.sh again\n` });
  });

  test("STOP_DRAW leaves a pid that is no drawing alone", () => {
    expect(sh(STOP_DRAW, stale)).toMatchObject({ code: 1, stderr: "no drawing runs there\n" });
  });
});

describe("asks", () => {
  const asked = project("buoy", {});
  const asks = join(asked, ".chartroom", "asks");

  test("START_ASK starts the question in the background, and FIND_ASKS reads the answers newest first", async () => {
    const asker = join(home, "asker", "draw", "ask.js");
    write(asker, 'import { mkdirSync, writeFileSync } from "node:fs"; const [folder, id, q] = process.argv.slice(2); writeFileSync(`${folder}/.chartroom/asks/${id}.json`, JSON.stringify({ id, question: JSON.parse(q).question, status: "done" }));');
    write(join(asks, "1.json"), '{"id":"1",\n"status":"done"}');
    Bun.spawnSync(["touch", "-t", "202001010000", join(asks, "1.json")]);
    write(join(asks, "notes.txt"), "not an answer");
    expect(sh(START_ASK, asked, asker, "2", JSON.stringify({ question: "Why?" }))).toMatchObject({ code: 0, stdout: "started\n" });
    for (let tries = 0; tries < 50 && !existsSync(join(asks, "2.json")); tries += 1) await Bun.sleep(100);
    expect(asksFrom(sh(FIND_ASKS, asked).stdout).map((one) => [one.id, one.question])).toEqual([["2", "Why?"], ["1", undefined]]);
  });

  test("an answer that comes after that of a newer question stays below it", () => {
    const tide = project("neap", {});
    for (const [id, date] of [["1767000000999", "202601020000"], ["999", "202601030000"], ["1767000001000", "202601010000"]]) {
      write(join(tide, ".chartroom", "asks", `${id}.json`), `{"id":"${id}"}`);
      Bun.spawnSync(["touch", "-t", date, join(tide, ".chartroom", "asks", `${id}.json`)]);
    }
    expect(asksFrom(sh(FIND_ASKS, tide).stdout).map((one) => one.id)).toEqual(["1767000001000", "1767000000999", "999"]);
  });

  test("asksFrom leaves out a line that is not an answer yet", () => {
    expect(asksFrom('{"id":"3"}\n{"id":\n\n')).toEqual([{ id: "3" }]);
  });

  describe("asksFor", () => {
    const answers = [
      { id: "6", focus: "api", card: "f:api/user.ts" },
      { id: "5", focus: null, card: "n:api" },
      { id: "4", focus: "api", card: null },
      { id: "3", focus: "ui", card: "n:api" },
      { id: "2", focus: null, card: null },
      { id: "1" },
    ];
    const ids = (found) => found.map((one) => one.id);

    test("a card picked gets only the answers about it, from whichever level it was picked on", () => {
      expect(ids(asksFor(answers, { focus: null, card: "n:api" }))).toEqual(["5", "3"]);
      expect(ids(asksFor(answers, { focus: "api", card: "f:api/user.ts" }))).toEqual(["6"]);
      expect(asksFor(answers, { focus: "api", card: "f:api/other.ts" })).toEqual([]);
    });

    test("with none picked, a level gets only the answers about itself, a record without a focus at the top", () => {
      expect(ids(asksFor(answers, { focus: "api", card: null }))).toEqual(["4"]);
      expect(ids(asksFor(answers, { focus: null, card: null }))).toEqual(["2", "1"]);
      expect(asksFor(answers, { focus: "ui", card: null })).toEqual([]);
    });
  });

  test("tell a question whose process still runs from one whose process is gone, which END_ASK stops", async () => {
    const lamp = project("lamp", {});
    const at = (file) => join(lamp, ".chartroom", file);
    const answering = join(home, "answering", "draw", "ask.js");
    write(answering, "setTimeout(() => {}, 60000);");
    const asker = Bun.spawn(["bun", answering]);
    const record = { id: "7", question: 'Why "status":"asking", "pid":1?', status: "asking", pid: asker.pid, startedAt: "2026-01-01T10:00:00.000Z" };
    write(at("asks/7.json"), JSON.stringify(record));
    write(at("explains/0a.json"), JSON.stringify({ ...record, id: "0a" }));
    write(at("asks/7.log"), "one\nENOSPC: no space left on device\n");
    const kept = () => [asksFrom(sh(FIND_ASKS, lamp).stdout)[0], asksFrom(sh(FIND_EXPLAIN, lamp, "0a").stdout)[0]];
    const asked = [{ folder: lamp, file: "asks/7.json" }, { folder: lamp, file: "explains/0a.json" }];
    const ended = () => endedFrom(sh(FIND_ENDED, ...asked.flatMap(({ folder, file }) => [folder, file])).stdout, asked).map((one) => one.state);
    try {
      expect(kept()).toEqual([{ ...record, isRunning: true }, { ...record, id: "0a", isRunning: true }]);
      expect([ended(), sh(END_ASK, lamp, "asks/7").code, kept()[0].status]).toEqual([["running", "running"], 1, "asking"]);
    } finally {
      asker.kill();
      await asker.exited;
    }
    expect(kept()).toEqual([record, { ...record, id: "0a" }]);
    expect(ended()).toEqual(["idle", "idle"]);
    expect(endedFrom(sh(FIND_ENDED, lamp, "asks/7.json").stdout, asked.slice(0, 1))[0].log).toBe("one ENOSPC: no space left on device");
    expect(sh(WHY_NOT_ASKED, lamp, "7").stdout.trim()).toBe("one ENOSPC: no space left on device");
    for (const file of ["asks/7", "explains/0a"]) expect(sh(END_ASK, lamp, file).code).toBe(0);
    expect(kept()).toEqual([{ ...record, status: "stopped" }, { ...record, id: "0a", status: "stopped" }]);
    expect([sh(END_ASK, lamp, "asks/7").code, sh(END_ASK, lamp, "asks/8").code, sh(FIND_EXPLAIN, lamp, "ff").stdout, sh(WHY_NOT_ASKED, lamp, "8").stdout]).toEqual([1, 1, "", ""]);
  });

  test("STOP_ASK leaves a pid that is no question alone", () => {
    expect(sh(STOP_ASK, String(process.pid))).toMatchObject({ code: 1, stderr: "that question is answered already\n" });
  });
});

describe("why something did not begin", () => {
  const CRASH = `chartroom: tmp was left out: ENOENT: no such file or directory
135 |   const question = explain ? EXPLAIN : asked;
140 |   await mkdir(dir, { recursive: true });
              ^
EACCES: permission denied, mkdir '/lamp/.chartroom/asks'
    path: "/lamp/.chartroom/asks",
 syscall: "mkdir",
   errno: -13,
    code: "EACCES"

      at async main (/repo/draw/ask.js:140:9)

Bun v1.4.2 (macOS arm64)
`;
  const NO_MODULE = "error: Cannot find module 'elkjs' from '/repo/draw/lay.js'\n\nBun v1.4.2 (macOS arm64)\n";
  const DENIED = "EACCES: permission denied, mkdir '/lamp/.chartroom/asks'";

  test("is the error in what Bun writes, not where in the code it was", () => {
    const shore = project("shore", { ".chartroom/asks/8.log": CRASH, ".chartroom/draw.log": CRASH });
    expect(sh(WHY_NOT_ASKED, shore, "8").stdout.trim()).toBe(DENIED);
    expect(mapFrom(sh(FIND_MAP, shore).stdout).log).toBe(DENIED);
    const [ask, chart] = endedFrom(sh(FIND_ENDED, shore, "asks/8.json", shore, "progress.json").stdout, [{ folder: shore, file: "asks/8.json" }, { folder: shore, file: "progress.json" }]);
    expect([ask.log, chart.log]).toEqual([DENIED, DENIED]);
    write(join(shore, ".chartroom/draw.log"), CRASH.split("\n")[0]);
    expect(mapFrom(sh(FIND_MAP, shore).stdout).log).toBe("");
    write(join(shore, ".chartroom/asks/8.log"), NO_MODULE);
    expect(sh(WHY_NOT_ASKED, shore, "8").stdout.trim()).toBe("Cannot find module 'elkjs' from '/repo/draw/lay.js'");
  });

  test("is found in what Bun really writes", () => {
    const pier = project("pier", { ".chartroom/asks/9.log": "" });
    const script = join(pier, "ask.js");
    write(script, 'import { mkdir } from "node:fs/promises";\nasync function main() {\n  await mkdir("/dev/null/asks");\n}\nawait main();\n');
    // On GitHub Actions Bun adds a line of its own for the page of the run.
    const { GITHUB_ACTIONS, ...env } = process.env;
    write(join(pier, ".chartroom/asks/9.log"), Bun.spawnSync(["bun", script], { env }).stderr.toString());
    expect(sh(WHY_NOT_ASKED, pier, "9").stdout.trim()).toMatch(/^E[A-Z]+: .*'\/dev\/null\/asks'$/);
  });

  test("is what the shell says when there can be no log", () => {
    const dune = project("dune", { ".chartroom/asks/old.json": "{}" });
    for (const [folder, script, args] of [[".chartroom/asks", START_ASK, ["10", "{}"]], [".chartroom", START_DRAW, [""]]]) {
      chmodSync(join(dune, folder), 0o500);
      const started = sh(script, dune, recorder, ...args);
      chmodSync(join(dune, folder), 0o700);
      expect([started.stdout, started.code === 0]).toEqual(["", false]);
      expect(started.stderr).toMatch(/\.log: [Pp]ermission denied/);
    }
  });
});

describe("CHANGED", () => {
  const repo = project("lantern", {});
  const git = (...args) => Bun.spawnSync(["git", "-C", repo, ...args], { env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
  const chartFile = join(repo, ".chartroom", "chart.json");

  test("counts the commits since the chart's head and the files changed after it was written", () => {
    git("init", "-q");
    write(join(repo, "a.ts"), "a");
    write(join(repo, "old.ts"), "old");
    git("add", ".");
    git("commit", "-q", "-m", "one");
    const head = git("rev-parse", "HEAD").stdout.toString().trim();
    write(join(repo, "old.ts"), "changed before the chart");
    Bun.spawnSync(["touch", "-t", "202001010000", join(repo, "old.ts")]);
    write(chartFile, "{}");
    write(join(repo, "a.ts"), "a, changed");
    git("commit", "-q", "-am", "two");
    write(join(repo, "b.ts"), "new");
    Bun.spawnSync(["touch", "-t", "203001010000", join(repo, "b.ts")]);
    expect(sh(CHANGED, repo, chartFile, "", head).stdout).toBe("1 1\n");
  });

  test("counts a head git no longer knows as a commit", () => {
    expect(sh(CHANGED, repo, chartFile, "", "0000000000000000000000000000000000000000").stdout).toBe("1 1\n");
  });
});

describe("CHANGED, one change at a time", () => {
  const who = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
  const FILES = ["plain.ts", "with space.ts", "café.ts", "app/a.ts", "app/b.ts", "other/c.ts"];
  let count = 0;
  let repo;
  const git = (...args) => Bun.spawnSync(["git", "-C", repo, ...args], { env: { ...process.env, ...who } }).stdout.toString().trim();
  const edit = (path, year = 2030) => {
    write(join(repo, path), `changed ${count++}`);
    Bun.spawnSync(["touch", "-t", `${year}01010000`, join(repo, path)]);
  };
  const commit = (path) => (edit(path, 2021), git("add", "."), git("commit", "-q", "-m", path));
  const charted = (folder = "", files = FILES) => {
    write(join(repo, folder, ".chartroom", "chart.json"), "{}");
    write(join(repo, folder, ".chartroom", ".gitignore"), "*\n");
    const chart = { files: new Map(files.map((path) => [path, {}])) };
    const head = git("rev-parse", "HEAD");
    return () => changedFrom(sh(CHANGED, join(repo, folder), join(repo, folder, ".chartroom", "chart.json"), "", head).stdout, chart);
  };
  const started = () => {
    repo = project(`changed-${count++}`, {});
    git("init", "-q", "-b", "main");
    for (const path of FILES) edit(path, 2020);
    git("add", ".");
    git("commit", "-q", "-m", "all");
  };

  const rows = {
    "an edited file": [() => edit("plain.ts"), { commits: 0, files: 1 }],
    "an edited file with a space in its name": [() => edit("with space.ts"), { commits: 0, files: 1 }],
    "an edited file with an accent in its name": [() => edit("café.ts"), { commits: 0, files: 1 }],
    "a deleted file": [() => rmSync(join(repo, "plain.ts")), { commits: 0, files: 1 }],
    "a deleted file with an accent in its name, taken out of git too": [() => git("rm", "-q", "café.ts"), { commits: 0, files: 1 }],
    "a renamed file": [() => git("mv", "plain.ts", "new name.ts"), { commits: 0, files: 1 }],
    "a file in a folder that is not in git yet": [() => (edit("jobs/run.ts"), edit("jobs/deep/er.ts")), { commits: 0, files: 2 }],
    "a commit": [() => commit("plain.ts"), { commits: 1, files: 0 }],
    "nothing": [() => {}, { commits: 0, files: 0 }],
  };
  for (const [name, [change, expected]] of Object.entries(rows)) {
    test(`sees ${name}`, () => {
      started();
      const changed = charted();
      change();
      expect(changed()).toEqual(expected);
    });
  }

  test("sees an older branch checked out, and a commit thrown away", () => {
    started();
    git("switch", "-q", "-c", "feature");
    commit("app/a.ts");
    commit("app/b.ts");
    const changed = charted();
    git("switch", "-q", "main");
    expect(changed()).toEqual({ commits: 2, files: 0 });
    git("switch", "-q", "feature");
    expect(changed()).toEqual({ commits: 0, files: 0 });
    git("reset", "-q", "--hard", "HEAD~1");
    expect(changed()).toEqual({ commits: 1, files: 0 });
  });

  test("leaves git's index as it is, so a commit or rebase of yours never finds it locked", () => {
    started();
    const changed = charted();
    const index = join(repo, ".git", "index");
    for (const path of FILES) Bun.spawnSync(["touch", join(repo, path)]);
    const before = readFileSync(index);
    changed();
    expect(readFileSync(index).equals(before)).toBe(true);
    git("status");
    expect(readFileSync(index).equals(before)).toBe(false);
  });

  test("tells what changed while another git holds the lock", () => {
    started();
    const changed = charted();
    edit("plain.ts");
    write(join(repo, ".git", "index.lock"), "");
    expect(changed()).toEqual({ commits: 0, files: 1 });
  });

  test("does not count what changed or went before the chart was written", () => {
    started();
    edit("app/a.ts", 2020);
    edit("jobs/old.ts", 2020);
    rmSync(join(repo, "plain.ts"));
    expect(charted("", [...FILES.filter((path) => path !== "plain.ts"), "jobs/old.ts"])()).toEqual({ commits: 0, files: 0 });
  });

  test("counts only what is in its folder for a chart of a folder inside a repository", () => {
    started();
    const changed = charted("app", ["a.ts", "b.ts"]);
    edit("other/c.ts");
    commit("other/c.ts");
    rmSync(join(repo, "plain.ts"));
    expect(changed()).toEqual({ commits: 0, files: 0 });
    edit("app/a.ts");
    rmSync(join(repo, "app/b.ts"));
    expect(changed()).toEqual({ commits: 0, files: 2 });
    commit("app/a.ts");
    expect(changed().commits).toBe(1);
  });
});

describe("fromScratchWords", () => {
  test("asks before drawing a chart again, with its files, the calls and about how long", () => {
    expect(fromScratchWords({ name: "Chartroom", sizes: [35] })).toEqual({
      ask: "Draw Chartroom again from scratch?",
      detail: "Your Claude names the parts again and describes all 35 files: about 2 calls, under a minute. The chart stays until the new one is done.",
    });
  });

  test("says how long a big project takes: a call is at most 40 files of one part, four at once, about 20 seconds each", () => {
    expect(fromScratchWords({ name: "Shop", sizes: [6000] }).detail).toContain("all 6,000 files: about 151 calls, about 13 minutes.");
    expect(fromScratchWords({ name: "Shop", sizes: [20000] }).detail).toContain("all 20,000 files: about 501 calls, about 42 minutes.");
    expect(fromScratchWords({ name: "Shop", sizes: [60000] }).detail).toContain("all 60,000 files: about 1,501 calls, about 2 hours.");
    expect(fromScratchWords({ name: "Shop", sizes: Array(400).fill(15) }).detail).toContain("all 6,000 files: about 401 calls, about 34 minutes.");
    expect(fromScratchWords({ name: "Shop", sizes: [1] }).detail).toContain("the one file: about 2 calls, under a minute.");
  });
});
