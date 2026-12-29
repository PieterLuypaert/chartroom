import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { impactOf } from "../mods/chartroom/impact-model.js";
import { allIn, called, click, element, withId, wordsIn } from "./fake-gpui.js";
import "./fake-herdr.js";

const { Impact } = await import("../mods/chartroom/impact.js");
const { impactSection } = await import("../mods/chartroom/impact-details.js");

const theme = Object.fromEntries(["foreground", "muted", "dim", "hover", "border", "selected"].map((name) => [name, `#${name}`]));
const SOURCE = "f:src/file0.ts";
const cx = { notify() {}, spawn() {} };
const { localStorage: hadStorage } = globalThis;
beforeAll(() => {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
});
afterAll(() => {
  if (hadStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = hadStorage;
});

let panel;
let picked;
let pointed;
function withDependents(near, far = 0) {
  const files = Array.from({ length: near + far + 1 }, (_, at) => ({ p: `src/file${at}.ts`, n: "app", name: `File ${String(at).padStart(3, "0")}`, d: "" }));
  const links = files.slice(1).map((file, at) => ({ a: `f:${file.p}`, b: at < near ? SOURCE : "f:src/file1.ts", k: "import", w: 1, labels: ["it"] }));
  const chart = readChart(JSON.stringify({ schema: "chartroom/chart@1", nodes: [{ id: "app", parent: null, label: "App" }], files, routes: [], links }));
  picked = [];
  pointed = [];
  panel = Object.assign(new Impact(), {
    chart, impactPlaced: new WeakMap(), impactAsked: 0, impactDirection: "usedBy", impactDirectOnly: false, hovered: null, impact: { chart, source: SOURCE, result: impactOf(chart, SOURCE) }, level: levelOf(chart, "app"),
    light() {}, pickKeepingImpact: (id) => picked.push(id), hover: (id, isOn) => pointed.push([id, isOn]),
  });
}
const drawn = () => element("list").children(impactSection(theme, panel.impactAsk({ id: SOURCE }, panel.level)));
const rows = (root = drawn()) => allIn(root).flatMap((one) => called(one, "id").map(([id]) => id)).filter((id) => id.startsWith("impact-f:"));
const pages = () => wordsIn(withId(drawn(), "impact-pages") ?? element("none"))[0] ?? null;
const turn = (id) => click(drawn(), id, cx);

describe("the list of what depends on a card", () => {
  beforeEach(() => withDependents(150, 30));

  test("is drawn whole, without pages, up to 60 rows", () => {
    withDependents(60);
    expect([rows().length, pages()]).toEqual([60, null]);
  });

  test("is drawn 60 rows at a time when it is longer, each of them once", () => {
    const seen = [];
    const words = [];
    for (let page = 0; page < 3; page += 1) {
      seen.push(...rows());
      words.push(pages());
      if (page < 2) turn("impact-page-on");
    }
    expect(words).toEqual(["1–60 of 180", "61–120 of 180", "121–180 of 180"]);
    expect([seen.length, new Set(seen).size]).toEqual([180, 180]);
    turn("impact-page-back");
    turn("impact-page-back");
    expect(pages()).toBe("1–60 of 180");
  });

  test("says over the rows of each page how far away they are, with how many there are in all", () => {
    const titles = () => wordsIn(drawn()).filter((one) => /^(Directly|Through one more)  /.test(one));
    expect(titles()).toEqual(["Directly  150"]);
    turn("impact-page-on");
    turn("impact-page-on");
    expect(titles()).toEqual(["Directly  150", "Through one more  30"]);
  });

  test("has nowhere to turn before its first page or after its last", () => {
    const turns = () => ["impact-page-back", "impact-page-on"].map((id) => called(withId(drawn(), id), "on_click").length);
    expect(turns()).toEqual([0, 1]);
    turn("impact-page-on");
    turn("impact-page-on");
    expect(turns()).toEqual([1, 0]);
  });

  test("has rows that can be clicked and pointed at on every page", () => {
    turn("impact-page-on");
    const [id] = rows();
    click(drawn(), id, cx);
    called(withId(drawn(), id), "on_hover")[0][0](true, cx);
    expect([picked, pointed]).toEqual([[id.replace("impact-", "")], [[id.replace("impact-", ""), true]]]);
  });

  test("starts at its first page again when it is another list", () => {
    turn("impact-page-on");
    panel.narrowImpact(true, cx);
    expect(pages()).toBe("1–60 of 150");
  });
});
