import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-claude-")));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const MINUTES_15 = 15 * 60 * 1000;
let count = 0;

function whyNot(script, { isLate = false } = {}) {
  const claude = join(work, `claude-${count++}`);
  writeFileSync(claude, `#!/bin/sh\n${script}\n`);
  chmodSync(claude, 0o755);
  const ask = `const { setTimeout: wait } = globalThis;
    if (${isLate}) globalThis.setTimeout = (work, ms) => wait(work, ms === ${MINUTES_15} ? 200 : ms);
    const { askClaude } = await import(${JSON.stringify(join(import.meta.dir, "..", "draw", "claude.js"))});
    const said = await askClaude({ cwd: ".", prompt: "?", schema: {} }).then(() => "answered", (error) => error.message);
    process.stdout.write(JSON.stringify(said));`;
  const run = Bun.spawnSync(["bun", "-e", ask], { cwd: work, env: { ...process.env, CHARTROOM_CLAUDE: claude } });
  return JSON.parse(run.stdout.toString().split("\n").at(-1));
}
const answer = (more) => `cat <<'JSON'\n${JSON.stringify({ killed: { parent: 0 }, is_error: true, num_turns: 1, subtype: "success", type: "result", ...more })}\nJSON`;

describe("why claude gave no answer", () => {
  test("is what claude says itself, also when it ends with an error", () => {
    expect(whyNot(`${answer({ result: "Not logged in · Please run /login" })}\nexit 1`)).toBe("Not logged in · Please run /login");
    expect(whyNot(`echo "a warning" >&2\n${answer({ result: "There's an issue with the selected model (opus).\nIt may not exist." })}\nexit 1`)).toBe("There's an issue with the selected model (opus). It may not exist.");
    expect(whyNot(answer({ result: "API Error: 529 Overloaded" }))).toBe("API Error: 529 Overloaded");
  });

  test("is the kind of error when claude has no words for it", () => {
    expect(whyNot(`${answer({ subtype: "error_during_execution" })}\nexit 1`)).toBe("claude ended with 1: error_during_execution");
    expect(whyNot(answer({ subtype: "error_max_turns", result: "" }))).toBe("claude ended with 0: error_max_turns");
  });

  test("is the end of what it wrote when that is no JSON", () => {
    expect(whyNot('echo "claude: command failed" >&2; exit 1')).toBe("claude ended with 1: claude: command failed");
    expect(whyNot("echo half an answer; exit 1")).toBe("claude ended with 1: half an answer");
    expect(whyNot("echo '[1, 2]'; exit 1")).toBe("claude ended with 1: [1, 2]");
  });

  test("names the signal when the system stops it, and the 15 minutes only when they have passed", () => {
    expect(whyNot("kill -9 $$")).toBe("the system stopped claude (SIGKILL)");
    expect(whyNot("exec sleep 30", { isLate: true })).toBe("claude took longer than 15 minutes and was stopped");
    expect(whyNot('sleep 30 >/dev/null 2>&1 & trap "kill $!; exit 143" TERM; wait', { isLate: true })).toBe("claude took longer than 15 minutes and was stopped");
  });
});
