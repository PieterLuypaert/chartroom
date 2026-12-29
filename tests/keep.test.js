import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { limitIn } from "../draw/claude.js";
import { undescribedIn } from "../mods/chartroom/drawing-model.js";
import "./fake-herdr.js";

const { messageFor, outcomeOf } = await import("../mods/chartroom/ready.js");

const FILES = 800;
const BATCH = 40;
const AT_ONCE = 4;
const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-keep-")));
const claudeLog = join(work, "claude.log");
const fakeClaude = join(work, "claude");
writeFileSync(fakeClaude, `#!/bin/sh\nexec bun ${join(import.meta.dir, "fake-claude.js")} "$@"\n`);
chmodSync(fakeClaude, 0o755);
afterAll(() => rmSync(work, { recursive: true, force: true }));

let project;
let count = 0;
beforeEach(() => {
  project = join(work, `harbour-${count++}`);
  for (const part of ["api", "web"]) {
    mkdirSync(join(project, part), { recursive: true });
    for (let index = 0; index < FILES / 2; index += 1) writeFileSync(join(project, part, `berth${index}.ts`), `export const berth = ${index};\n`);
  }
  Bun.spawnSync(["git", "init", "-q", project]);
});

const command = (flags) => ["bun", join(import.meta.dir, "..", "draw", "draw.js"), project, ...flags];
const env = (extra) => ({ ...process.env, CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: claudeLog, ...extra });
function draw(flags = [], extra = {}) {
  writeFileSync(claudeLog, "");
  return Bun.spawnSync(command(flags), { env: env(extra), stdout: "ignore", stderr: "ignore", timeout: 10000, killSignal: "SIGKILL" }).exitCode;
}

async function drawUntilItHangs(flags, after) {
  writeFileSync(claudeLog, "");
  const run = Bun.spawn(command(flags), { env: env({ FAKE_CLAUDE_HANG_AFTER: String(after) }), stdout: "ignore", stderr: "ignore" });
  const hung = () => asked().filter((line) => line === "hang").length;
  for (let tries = 0; tries < 400 && hung() < AT_ONCE; tries += 1) await Bun.sleep(25);
  expect(hung()).toBe(AT_ONCE);
  return run;
}

const read = (name) => JSON.parse(readFileSync(join(project, ".chartroom", name), "utf8"));
const hasChart = () => existsSync(join(project, ".chartroom", "chart.json"));
const asked = () => readFileSync(claudeLog, "utf8").trim().split("\n");
const filesAsked = () => asked().filter((line) => line.startsWith("describe ")).flatMap((line) => line.split(" ").slice(1));
const filesKept = () => Object.keys(read("state.json").files);

describe("a drawing from scratch of a finished chart", () => {
  const names = () => read("chart.json").files.filter((file) => file.name.startsWith("Named ") && file.d.startsWith("What ")).length;

  test("keeps the descriptions of the files Claude was too busy for", () => {
    expect(draw()).toBe(0);
    writeFileSync(join(project, "api", "berth399.ts"), "export const berth = 'moved';\n");
    expect(draw(["--fresh"], { FAKE_CLAUDE_BUSY_AFTER: "6" })).toBe(0);
    const described = filesAsked();
    expect(described.length).toBeLessThan(FILES);
    expect(described).not.toContain("api/berth399.ts");
    expect([names(), filesKept().length, read("progress.json").undescribed]).toEqual([FILES, FILES, 1]);
    expect(draw(["--update"])).toBe(0);
    expect(filesAsked()).toEqual(["api/berth399.ts"]);
  });

  test("keeps them too when it was asked for without a flag and ends at the usage limit", () => {
    expect(draw()).toBe(0);
    expect(draw([], { FAKE_CLAUDE_LIMIT_AFTER: "6" })).toBe(1);
    expect(filesAsked().length).toBeLessThan(FILES);
    expect(filesKept()).toHaveLength(FILES);
  });
});

describe("a drawing that ends early", () => {
  test("at a full usage limit stops at once, says so, and the next one asks only for the rest", () => {
    expect(draw([], { FAKE_CLAUDE_LIMIT_AFTER: "6" })).toBe(1);
    const progress = read("progress.json");
    expect(progress).toMatchObject({ step: "failed", limit: { resets: "at 3pm" }, files: FILES, error: "Your Claude's usage limit was reached. It resets at 3pm. The next drawing goes on where this stopped." });
    expect(asked().filter((line) => line === "limit").length).toBeLessThanOrEqual(AT_ONCE);
    const kept = filesKept();
    expect(kept.length).toBeGreaterThanOrEqual((6 - AT_ONCE + 1) * BATCH);
    expect(kept.length).toBe(progress.kept);
    expect(read("state.json").isPartial).toBe(true);
    expect(progress.parts.map((part) => [part.label, part.files])).toEqual([["The api", FILES / 2], ["The web", FILES / 2]]);
    expect(progress.parts.reduce((sum, part) => sum + part.done, 0)).toBe(kept.length);
    expect([hasChart(), existsSync(join(project, ".chartroom", "pid"))]).toEqual([false, false]);

    expect(draw()).toBe(0);
    expect(asked()).not.toContain("parts");
    expect(new Set([...filesAsked(), ...kept]).size).toBe(FILES);
    expect(filesAsked().length).toBe(FILES - kept.length);
    expect(read("progress.json")).toMatchObject({ step: "done", kept: FILES, error: null });
    expect(read("progress.json").limit).toBeUndefined();
    expect(read("chart.json").files.every((file) => file.name.startsWith("Named "))).toBe(true);
    expect(read("state.json").isPartial).toBeUndefined();
  }, 30000);

  test("at a usage limit that was full from the start promises nothing it did not keep", () => {
    expect(draw([], { FAKE_CLAUDE_LIMIT_AFTER: "scan" })).toBe(1);
    expect(asked()).toEqual(["limit"]);
    expect(read("progress.json")).toMatchObject({ step: "failed", error: "Your Claude's usage limit was reached. It resets at 3pm." });
    expect(existsSync(join(project, ".chartroom", "state.json"))).toBe(false);
  }, 30000);

  test("at a full usage limit cuts off the calls still running", async () => {
    expect(draw([], { FAKE_CLAUDE_LIMIT_AFTER: "4", FAKE_CLAUDE_HANG_ON: "api/berth0.ts" })).toBe(1);
    expect(asked()).toContain("hang");
    for (let tries = 0; tries < 80 && !asked().includes("cut off"); tries += 1) await Bun.sleep(25);
    expect(asked()).toContain("cut off");
    expect(read("progress.json").limit).toEqual({ resets: "at 3pm" });
  }, 30000);

  test("by a stop keeps what it described, and an update asks only for the rest", async () => {
    const run = await drawUntilItHangs([], 6);
    for (let tries = 0; tries < 80 && read("progress.json").done < 6 * BATCH; tries += 1) await Bun.sleep(25);
    const { done, parts } = read("progress.json");
    expect(parts).toMatchObject([{ label: "The api", done, isNow: true }, { label: "The web", done: 0 }]);
    run.kill("SIGTERM");
    await run.exited;
    const kept = filesKept();
    expect(kept.length).toBeGreaterThanOrEqual(6 * BATCH);
    expect(kept.sort()).toEqual(filesAsked().sort());
    expect(read("progress.json")).toMatchObject({ step: "stopped", kept: kept.length, files: FILES });
    expect(draw(["--update"])).toBe(0);
    expect(filesAsked().length).toBe(FILES - kept.length);
    expect(hasChart()).toBe(true);
  }, 30000);

  test("by dying on the spot has kept its work from every tenth batch", async () => {
    const run = await drawUntilItHangs([], 13);
    run.kill("SIGKILL");
    await run.exited;
    expect(filesKept().length).toBe(10 * BATCH);
    expect(draw()).toBe(0);
    expect(filesAsked().length).toBe(FILES - 10 * BATCH);
  }, 30000);

  test("by dying before the first save still has the parts Claude named", async () => {
    const run = await drawUntilItHangs([], 1);
    run.kill("SIGKILL");
    await run.exited;
    expect(draw()).toBe(0);
    expect(asked()).not.toContain("parts");
    expect(filesAsked().length).toBe(FILES);
  }, 30000);

  test("while drawing again from scratch keeps the descriptions it had not come to", () => {
    expect(draw()).toBe(0);
    expect(draw(["--fresh"], { FAKE_CLAUDE_LIMIT_AFTER: "4" })).toBe(1);
    expect(asked()[0]).toBe("parts");
    expect(read("progress.json")).toMatchObject({ isFresh: true, isUpdate: false });
    expect(read("progress.json").error).toEndWith("Update goes on where this stopped.");
    expect([filesKept().length, hasChart()]).toEqual([FILES, true]);
    expect(draw(["--update"])).toBe(0);
    expect(filesAsked()).toEqual([]);
  }, 30000);

  test("does not stand in the way of drawing again from scratch", () => {
    expect(draw([], { FAKE_CLAUDE_LIMIT_AFTER: "4" })).toBe(1);
    expect(draw(["--fresh"])).toBe(0);
    expect([asked()[0], filesAsked().length]).toEqual(["parts", FILES]);
  }, 30000);

  test("while updating still says what is new since the last chart, once it is drawn", () => {
    const changed = 2 * AT_ONCE * BATCH;
    expect(draw()).toBe(0);
    for (let index = 0; index < changed; index += 1) writeFileSync(join(project, "api", `berth${index}.ts`), `export const berth = "${index}";\n`);
    expect(draw(["--update"], { FAKE_CLAUDE_LIMIT_AFTER: String(AT_ONCE) })).toBe(1);
    expect(read("chart.json").changes).toBeUndefined();
    expect(draw(["--update"])).toBe(0);
    expect(filesAsked().length).toBeLessThan(changed);
    expect(read("chart.json").changes.length).toBe(changed);
    expect(read("chart.json").changes.every((one) => one.c === "changed")).toBe(true);
  }, 30000);

  test("before there was a chart calls nothing new, also with a file changed since", () => {
    expect(draw([], { FAKE_CLAUDE_LIMIT_AFTER: "6" })).toBe(1);
    writeFileSync(join(project, "api", "berth0.ts"), "export const berth = null;\n");
    expect(draw()).toBe(0);
    expect(read("chart.json").changes).toBeUndefined();
  }, 30000);

  test("because the chart cannot be written leaves the descriptions whole", () => {
    mkdirSync(join(project, ".chartroom", "chart.json", "in the way"), { recursive: true });
    expect(draw()).toBe(1);
    expect(read("progress.json").step).toBe("failed");
    expect([read("state.json").isPartial, filesKept().length]).toEqual([undefined, FILES]);
    rmSync(join(project, ".chartroom", "chart.json"), { recursive: true });
    writeFileSync(join(project, "api", "berth0.ts"), "export const berth = null;\n");
    expect(draw(["--update"])).toBe(0);
    expect(read("chart.json").changes).toBeUndefined();
  }, 30000);
});

describe("a drawing that ends with files left undescribed", () => {
  const missing = () => [undescribedIn(read("chart.json"), null), undescribedIn(null, read("progress.json"))];
  const message = () => {
    const one = { kind: "chart", folder: project, label: "harbour", since: 0 };
    return messageFor(one, outcomeOf(one, { state: "idle", record: read("progress.json"), log: "", name: "Harbour" }));
  };

  test("because some calls failed says how many, until an update has described them", () => {
    expect(draw([], { FAKE_CLAUDE_BUSY_AFTER: "6" })).toBe(0);
    const described = read("chart.json").files.filter((file) => file.name.startsWith("Named ")).length;
    expect(described).toBeGreaterThan(0);
    expect(described).toBeLessThan(FILES);
    expect(missing()).toEqual([FILES - described, FILES - described]);
    expect(message()).toMatchObject({ title: "The chart of Harbour is ready", body: `${FILES - described} files have no description yet. Update asks for them. Click to open the chart.` });
    expect(draw(["--update"])).toBe(0);
    expect(filesAsked().length).toBe(FILES - described);
    expect(missing()).toEqual([0, 0]);
    expect(message().body).toBe("Click to open it.");
  }, 30000);

  test("because an answer left files out says how many", () => {
    expect(draw([], { FAKE_CLAUDE_LEAVE_OUT: "10" })).toBe(0);
    const left = 10 * (FILES / BATCH);
    expect(missing()).toEqual([left, left]);
    expect(message().body).toStartWith(`${left} files have no description yet.`);
  }, 30000);

  test("still says so on its chart after an update that ended early", () => {
    expect(draw([], { FAKE_CLAUDE_LEAVE_OUT: "10" })).toBe(0);
    const [left] = missing();
    expect(draw(["--update"], { FAKE_CLAUDE_FAIL: "1" })).toBe(1);
    expect(undescribedIn(read("chart.json"), read("progress.json"))).toBe(left);
  }, 30000);
});

describe("limitIn", () => {
  const when = (said) => limitIn(said)?.resets;

  test("knows the ways the claude CLI says a limit is full, and when it resets", () => {
    expect(when("You've hit your session limit · resets 3pm (Europe/Brussels)")).toBe("at 3pm");
    expect(when("You’ve hit your weekly limit ∙ resets Dec 26 at 3:30pm")).toBe("on Dec 26 at 3:30pm");
    expect(when("You've hit your limit. It resets in 2 hours.")).toBe("in 2 hours");
    for (const said of ["You've hit your usage limit", "You've hit your org's monthly spend limit · /usage-credits to raise it", "You're out of extra usage", "Claude AI usage limit reached|1766500000", "Credit balance is too low"]) expect(when(said)).toBeNull();
    expect(limitIn("You've hit your usage limit").words).toBe("Your Claude's usage limit was reached.");
  });

  test("takes nothing else for it", () => {
    for (const said of ["Server is temporarily limiting requests (not your usage limit)", "Not logged in", "API Error: 529 Overloaded", "Request too large", "claude ended with 1: rate limiter reached its limit", ""]) expect(limitIn(said)).toBeNull();
  });
});
