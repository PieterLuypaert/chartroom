import { describe, expect, test } from "bun:test";
import { bigFigures, cardsIn, endedHead, fillOf, ghostsIn, heightOf, isUnfinished, leftWords, nowWords, roomFor, runningWords, shareOf, stepAt, undescribedIn, undescribedWords } from "../mods/chartroom/drawing-model.js";

const at = (seconds) => new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString();
const parts = (count) => Array.from({ length: count }, (_, index) => ({ label: `Part ${index}`, kind: "ui", files: 10, changed: index % 2, done: index, isNow: index === count - 1 }));
const describing = { step: "describe", done: 400, total: 1600, kept: 940, files: 2140, parts: parts(3), startedAt: at(0), describingSince: at(60), updatedAt: at(120) };

describe("the files without a description", () => {
  const chart = (counts) => ({ meta: { counts } });

  test("are counted by the chart, or by the drawing that made it when the chart does not say", () => {
    const done = { ...describing, step: "done" };
    expect(undescribedIn(chart({ undescribed: 3 }), { ...describing, step: "failed" })).toBe(3);
    expect(undescribedIn(chart({ undescribed: 0 }), done)).toBe(0);
    expect(undescribedIn(chart({ files: 2140 }), done)).toBe(1200);
    for (const progress of [null, describing, { ...done, step: "stopped" }, { step: "done" }]) expect(undescribedIn(chart({}), progress)).toBe(0);
  });

  test("are said by their number, or not at all", () => {
    expect([0, 1, 1200].map(undescribedWords)).toEqual(["", "1 file has no description yet.", "1,200 files have no description yet."]);
  });
});

describe("how far a drawing is", () => {
  const share = (progress) => Math.round(shareOf(progress) * 100);

  test("runs from nothing to all over the four steps, never back", () => {
    const steps = [null, { step: "scan", done: 0, total: 0 }, { step: "scan", done: 50, total: 100 }, { step: "parts", files: 100 }, { ...describing, kept: 0 }, { ...describing, kept: 1070 }, { ...describing, step: "build" }, { ...describing, step: "done" }];
    expect(steps.map(share)).toEqual([0, 0, 5, 10, 35, 63, 90, 100]);
  });

  test("goes on where the last one stopped, counting what was kept", () => {
    const stopped = { ...describing, step: "stopped" };
    expect(share(describing)).toBe(share(stopped));
    expect(stepAt(stopped)).toEqual(stepAt(describing));
  });

  test("says what happens now, counting every file and not only this run's", () => {
    expect(nowWords(describing)).toBe("Claude is describing every file: 940 of 2,140.");
    expect(nowWords(null)).toBe("Starting.");
    expect(nowWords({ ...describing, isUpdate: true, done: 0, total: 1 })).toBe("Claude is describing what changed: 0 of 1 file.");
    expect(nowWords({ ...describing, isUpdate: true, done: 0, total: 0 })).toBe("Putting it all together.");
  });
});

describe("how long it still takes", () => {
  test("goes by the pace of this run, as of the last batch", () => {
    expect(leftWords(describing)).toBe("about 3 min left");
    expect(leftWords({ ...describing, done: 1500 })).toBe("under a minute left");
    expect(leftWords({ ...describing, done: 1600 })).toBe("almost there");
    expect(leftWords({ ...describing, updatedAt: at(60 + 3600) })).toBe("about 3 hours left");
  });

  test("before the first batch goes by the size, and says nothing while reading", () => {
    expect(leftWords({ ...describing, done: 0, total: 2140 })).toBe("about 9 min left");
    expect(leftWords({ ...describing, done: 0, total: 2140, calls: 61 })).toBe("about 5 min left");
    expect(leftWords({ step: "parts", files: 2140 })).toBe("about 10 min left");
    expect(leftWords({ step: "scan", done: 5, total: 10 })).toBe("");
  });

  test("tells how long it has run", () => {
    expect(runningWords({ startedAt: at(0) }, Date.parse(at(40)))).toBe("running 40 s");
    expect(runningWords({ startedAt: at(0) }, Date.parse(at(200)))).toBe("running 3 min");
    expect(runningWords({ step: "scan" })).toBe("");
  });
});

describe("a drawing that ended", () => {
  test("at the usage limit says what is kept and when the limit resets", () => {
    expect(endedHead({ ...describing, step: "failed", error: "x", limit: { resets: "at 3pm" } })).toEqual({
      title: "Your Claude's usage limit was reached", kept: "940 of 2,140 files are described and kept. Your limit resets at 3pm.", reason: "", lasted: "stopped after 2 min",
    });
    expect(endedHead({ ...describing, step: "failed", limit: { resets: null } }).kept).toBe("940 of 2,140 files are described and kept.");
  });

  test("by a stop, a failure or a kill says so, and promises only what was saved", () => {
    expect(endedHead({ ...describing, step: "stopped" }).title).toBe("The drawing was stopped");
    expect(endedHead({ ...describing, step: "failed", error: "Not logged in" })).toMatchObject({ title: "The drawing failed", reason: "Not logged in", lasted: "failed after 2 min" });
    expect(endedHead(describing)).toMatchObject({ title: "The drawing ended early", kept: "What Claude described is kept, up to the last time it was saved." });
    expect(endedHead({ ...describing, step: "stopped", kept: 0 }).kept).toBe("The parts are named and kept; no file is described yet.");
  });

  test("is one to go on from only when its parts were named and it did not finish", () => {
    expect([describing, { ...describing, step: "done" }, { step: "failed" }, null].map(isUnfinished)).toEqual([true, false, false, false]);
  });
});

test("the card before a big project gives the files, the calls and the time", () => {
  expect(bigFigures(18400).map((one) => one.figure)).toEqual(["18,400", "597", "~50 min"]);
  expect(bigFigures(5001).map((one) => one.figure)).toEqual(["5,001", "197", "~17 min"]);
  expect(bigFigures(60000)[2].figure).toBe("~2.5 h");
});

test("the calls named before a first drawing are close to what projects took, by files and calls", () => {
  for (const [files, made] of [[1, 2], [48, 8], [163, 17], [220, 22], [261, 23], [480, 33], [855, 39], [1008, 73], [6128, 166]]) {
    const said = Number(bigFigures(files)[1].figure);
    expect([files, said / made > 0.75, said / made < 1.5]).toEqual([files, true, true]);
  }
});

describe("the map", () => {
  const sizes = [[1100, 720], [1100, 460], [760, 1400], [460, 760], [460, 600], [320, 520], [300, 200]].map(([width, height]) => ({ width, height }));

  test("fits its cards, its count and its bar in the room there is", () => {
    for (const size of sizes) {
      const room = roomFor(size);
      expect(room.width).toBeLessThanOrEqual(size.width - 32);
      if (room.rows > 1) expect(heightOf(room, room.most) + 300).toBeLessThanOrEqual(size.height);
      expect(ghostsIn(room) % room.columns).toBe(0);
      expect(ghostsIn(room)).toBeGreaterThan(0);
    }
    expect(sizes.map((size) => roomFor(size).columns)).toEqual([3, 3, 3, 2, 2, 1, 1]);
  });

  test("fills an update's cards by the files that changed", () => {
    const part = (changed, left) => fillOf({ files: 100, changed, done: 100 - left }, true);
    expect(part(0, 0)).toEqual({ share: 0, isDone: false, words: "nothing changed" });
    expect(part(4, 4)).toEqual({ share: 0, isDone: false, words: "4 changed files" });
    expect(part(4, 1)).toEqual({ share: 0.75, isDone: false, words: "3 of 4 changed files" });
    expect(part(1, 0)).toEqual({ share: 1, isDone: true, words: "1 changed file" });
  });

  test("gathers the parts it has no room for in its last card", () => {
    expect(cardsIn(parts(6), 6)).toHaveLength(6);
    const cards = cardsIn(parts(8), 6);
    expect(cards).toHaveLength(6);
    expect(cards.at(-1)).toMatchObject({ label: "3 more parts", files: 30, changed: 2, done: 5 + 6 + 7, isNow: true });
    expect(cardsIn(parts(8), 1)).toMatchObject([{ label: "All 8 parts", files: 80 }]);
  });
});
