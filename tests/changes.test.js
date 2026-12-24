import { describe, expect, test } from "bun:test";
import { buildChart, chartText } from "../draw/build.js";
import { changesSince, drawnBefore } from "../draw/changes.js";

const CHANGES = [
  { p: "api/src/routes/tides.ts", c: "changed" },
  { p: "api/src/routes/ports.ts", c: "new" },
  { p: "api/src/index.ts", c: "changed" },
  { p: "jobs/notify.py", c: "moved", from: "jobs/mail.py" },
  { p: "jobs/old.py", c: "gone", name: "Old fetch", n: "jobs" },
  { p: "scripts/seed.ts", c: "gone", name: "Seed", n: null },
];

describe("what changed since the last drawing", () => {
  const file = (path, hash) => ({ path, hash });
  const since = (drawn, files) => changesSince(drawn, files, { nameOf: (path) => `Named ${path}`, ownersOf: (paths) => new Map(paths.map((path) => [path, path.startsWith("api/") ? "api" : null])) });

  test("is nothing for a first drawing, and nothing when no code changed", () => {
    expect(since(null, [file("api/a.ts", "1")])).toEqual([]);
    expect(since({ "api/a.ts": "1" }, [file("api/a.ts", "1")])).toEqual([]);
  });

  test("tells new, changed, moved and removed files apart", () => {
    const drawn = { "api/a.ts": "1", "api/b.ts": "2", "api/c.ts": "3", "api/d.ts": "4", "e.ts": "5" };
    expect(since(drawn, [file("api/a.ts", "1"), file("api/b.ts", "2b"), file("api/n.ts", "9"), file("web/c.ts", "3")])).toEqual([
      { p: "api/b.ts", c: "changed" },
      { p: "api/n.ts", c: "new" },
      { p: "web/c.ts", c: "moved", from: "api/c.ts" },
      { p: "api/d.ts", c: "gone", name: "Named api/d.ts", n: "api" },
      { p: "e.ts", c: "gone", name: "Named e.ts", n: null },
    ]);
  });

  test("takes a copy for new, and one removed file for one move only", () => {
    expect(since({ "a.ts": "1" }, [file("a.ts", "1"), file("b.ts", "1")])).toEqual([{ p: "b.ts", c: "new" }]);
    expect(since({ "a.ts": "1" }, [file("b.ts", "1"), file("c.ts", "1")])).toEqual([{ p: "b.ts", c: "moved", from: "a.ts" }, { p: "c.ts", c: "new" }]);
    expect(since({ "a.ts": "1", "b.ts": "1" }, [file("c.ts", "1"), file("d.ts", "1")])).toEqual([{ p: "c.ts", c: "moved", from: "a.ts" }, { p: "d.ts", c: "moved", from: "b.ts" }]);
  });

  test("calls a file changed when it now holds what a removed one held", () => {
    expect(since({ "a.ts": "1", "b.ts": "2" }, [file("b.ts", "1")]).map((one) => [one.p, one.c])).toEqual([["b.ts", "changed"], ["a.ts", "gone"]]);
  });

  test("takes no empty file for another one that moved", () => {
    const empty = Bun.hash("").toString(16);
    expect(since({ "a/__init__.py": empty }, [file("b/__init__.py", empty)]).map((one) => one.c)).toEqual(["new", "gone"]);
  });

  test("starts from the last finished drawing, also one of an older release", () => {
    const files = { "a.ts": { hash: "1", name: "A", d: "" } };
    expect(drawnBefore(null)).toBeNull();
    expect(drawnBefore({ files })).toEqual({ "a.ts": "1" });
    expect(drawnBefore({ files, isPartial: true })).toBeNull();
    expect(drawnBefore({ files, isPartial: true, drawn: { "a.ts": "0" } })).toEqual({ "a.ts": "0" });
    expect(drawnBefore({ files, drawn: null })).toBeNull();
  });

  test("stands at the end of the chart's file, and only when there is any", () => {
    const parts = { project: { name: "Shop", summary: "" }, parts: [], outside: [], links: [] };
    const scan = { root: "/shop", name: "shop", repos: [], files: [], routes: [], links: [] };
    const built = (changes) => buildChart({ scan, parts, owner: new Map(), described: { files: {}, endpoints: {} }, changes, generatedAt: "2026-12-24T10:00:00.000Z" });
    expect(Object.keys(built([]))).not.toContain("changes");
    expect(chartText(built([]))).toBe(chartText(built(undefined)));
    expect(Object.keys(built(CHANGES)).at(-1)).toBe("changes");
  });
});
