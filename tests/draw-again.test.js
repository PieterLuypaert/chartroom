import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-again-")));
const claudeLog = join(work, "claude.log");
const fakeClaude = join(work, "claude");
writeFileSync(fakeClaude, `#!/bin/sh\nexec bun ${join(import.meta.dir, "fake-claude.js")} "$@"\n`);
chmodSync(fakeClaude, 0o755);
afterAll(() => rmSync(work, { recursive: true, force: true }));

let project;
let count = 0;
beforeEach(() => {
  project = join(work, `shop-${count++}`);
  mkdirSync(project);
  Bun.spawnSync(["git", "init", "-q", project]);
});

const write = (path, text) => {
  mkdirSync(join(project, path, ".."), { recursive: true });
  writeFileSync(join(project, path), text);
};
const many = (part, count) => Array.from({ length: count }, (_, index) => write(`${part}/file${index}.ts`, `export const value = "${part} ${index}";\n`));
function draw(flags = [], extra = {}) {
  writeFileSync(claudeLog, "");
  const run = Bun.spawnSync(["bun", join(import.meta.dir, "..", "draw", "draw.js"), project, ...flags], { env: { ...process.env, CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: claudeLog, ...extra } });
  return run.exitCode;
}
const moves = (list) => ({ FAKE_CLAUDE_MOVES: JSON.stringify(Object.fromEntries(Object.entries(list).map(([from, to]) => [join(project, from), to && join(project, to)]))) });
const chart = () => JSON.parse(readFileSync(join(project, ".chartroom", "chart.json"), "utf8"));
const progress = () => JSON.parse(readFileSync(join(project, ".chartroom", "progress.json"), "utf8"));
const asked = () => readFileSync(claudeLog, "utf8").trim().split("\n").filter(Boolean);
const labels = () => chart().nodes.map((node) => node.label);

test("a pattern from Claude with braces, and one that cannot be read, do not end the drawing", () => {
  write("web/page.ts", "export const page = 1;\n");
  write("vite.config.ts", "export default {};\n");
  expect(draw([], { FAKE_CLAUDE_PATHS: JSON.stringify({ web: ["{*.config.js,*.config.ts}", null, "web/**"] }) })).toBe(0);
  expect(chart().files.map((file) => [file.p, file.n])).toEqual([["vite.config.ts", "web"], ["web/page.ts", "web"]]);
});
