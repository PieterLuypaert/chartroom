import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { layOutLevels } from "../draw/lay.js";
import { broughtIn, cameFrom, hashOf, keptInView, levelAt, linksOf, wholeFit, widthFit, zoomedAt } from "../draw/page/view.js";
import { elkLevel } from "../mods/chartroom/layout.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import "./fake-gpui.js";

const { iconsOf, liveLevelOf } = await import("../mods/chartroom/picture.js");
const { cardNumbers, dayOf, listedLevelOf, pageInSlices, pageOf, pageWords, partsWithLevel } = await import("../mods/chartroom/page.js");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const raw = JSON.parse(read("./tide-tables.json"));
const view = read("../draw/page/view.js");
const style = read("../draw/page/style.css");
const t = { chrome: "#eae1d4", background: "#f1eae0", raised: "#faf5ec", selected: "#ddd2c0", hover: "#e3d9c9", border: "#dacfbe", foreground: "#1c1713", muted: "#6a5f53", dim: "#8a7f73", accent: "#b93c0b", solid: "#1c1713", solid_foreground: "#f1eae0" };
const ICON = '<svg xmlns="x" width="24" viewBox="0 0 24 24" stroke="currentColor"><path d="M4 4h16"/></svg>';
const NASTY = ["</script><script>hacked()</script>", '"><img src=x onerror="hacked()">', "</template><svg onload=hacked()>", "<!--<script>", "</title></style>", "a\u2028b\u2029c\u0000d", "\ud800half"];

async function shot(source = raw, more = {}) {
  const chart = readChart(JSON.stringify(source));
  const all = partsWithLevel(chart).map((part) => levelOf(chart, part));
  const laid = await layOutLevels(all.map((level, index) => elkLevel(String(index), level, "RIGHT")));
  const icons = new Map(iconsOf(all.flatMap((level) => [...level.inside, ...level.outside])).map((name) => [name, ICON]));
  const { cards, numberOf } = cardNumbers();
  const levels = all.map((level, index) => ({ level, drawn: liveLevelOf({ t, level, elk: laid[index], direction: "RIGHT", icons, numberOf }) }));
  return { t, chart, levels, cards, icons, view, style, savedAt: new Date(2026, 11, 25, 12), mark: "chartroom-1234", nonce: "n0nce", ...more };
}

function spoiled() {
  let count = 0;
  const spoil = (words) => `${words ?? ""} ${NASTY[count++ % NASTY.length]}`;
  const source = structuredClone(raw);
  source.project = { name: spoil("Tide"), summary: NASTY.join(" ") };
  for (const node of source.nodes) Object.assign(node, { label: spoil(node.label), summary: spoil(node.summary) });
  for (const file of source.files) Object.assign(file, { name: spoil(file.name), d: spoil(file.d) });
  for (const route of source.routes) route.p = spoil(route.p);
  for (const link of source.links) link.labels = (link.labels ?? link.names ?? []).map(spoil);
  return source;
}

const dataIn = (html) => JSON.parse(/<script type="application\/json" id="chart">([^]*?)<\/script>/.exec(html)[1]);
const count = (html, part) => html.split(part).length - 1;

let page;
let data;
beforeAll(async () => {
  page = pageOf(await shot());
  data = dataIn(page);
});

describe("the page of a whole chart", () => {
  test("holds every level, each reached from the one above it by a card", () => {
    const chart = readChart(JSON.stringify(raw));
    const openable = [...chart.nodes.keys()].filter((id) => chart.children.has(id) || chart.filesOf.has(id));
    expect(data.levels.map((level) => level.part).sort()).toEqual([null, ...openable].sort());
    expect(count(page, "<template data-level=")).toBe(openable.length);
    const drawn = [/<div id="world">([^]*?)<\/main>/.exec(page)[1], ...[...page.matchAll(/<template data-level="\d+">([^]*?)<\/template>/g)].map(([, inside]) => inside)];
    data.levels.forEach((level, index) => {
      if (index === 0) return;
      const above = level.trail.at(-2);
      const card = data.cards.findIndex((one) => one.opens === index);
      expect(drawn[above]).toContain(`data-card="${card}"`);
    });
  });

  test("lights the lines a card has, by numbers the drawing and the data share", async () => {
    const { levels, cards } = await shot();
    levels.forEach(({ level, drawn }, index) => {
      const paths = [...drawn.matchAll(/<path data-line="(\d+)"/g)].map(([, number]) => Number(number));
      const rings = [...drawn.matchAll(/<g data-line="(\d+)"/g)].map(([, number]) => Number(number));
      expect(paths).toEqual(level.lines.map((_line, number) => number));
      expect(rings).toEqual(paths);
      expect(data.levels[index].lines.map(([from, to]) => [from, to])).toEqual(level.lines.map((line) => [cards.get(line.from).number, cards.get(line.to).number]));
    });
  });

  test("says of a file what the chart says: its description, path and endpoints", () => {
    const file = data.cards.find((card) => card.where?.startsWith("api/src/routes/tides.ts"));
    expect(file).toMatchObject({ word: "file", icon: "file-text", routes: [["GET", "/tides/:port"]] });
    expect(file.about).toBe(raw.files.find((one) => one.p === "api/src/routes/tides.ts").d);
    expect(file.opens).toBeUndefined();
  });

  test("says from which project it is and when it was drawn and saved", async () => {
    expect(page).toContain("<footer>The chart of Tide Tables, saved 25 Dec 2026</footer>");
    const drawn = pageOf(await shot({ ...raw, meta: { ...raw.meta, generatedAt: new Date(2026, 10, 3, 12).toISOString() } }));
    expect(drawn).toContain("<footer>The chart of Tide Tables, drawn 3 Nov 2026, saved 25 Dec 2026</footer>");
    expect([dayOf(null), dayOf("soon")]).toEqual(["", ""]);
  });

  test("keeps to what the chart shows: no folder of yours, no commits, no hashes", async () => {
    const root = "/Users/skipper/secret-client/tide";
    const html = pageOf(await shot({ ...raw, meta: { root, repos: [{ path: "", branch: "secret-branch", head: "abc123def" }] }, files: raw.files.map((file) => ({ ...file, rev: "feedbeef" })) }));
    expect(html).not.toMatch(/skipper|secret|abc123def|feedbeef/);
  });

  test("takes the theme's colors, and says whether they are dark", async () => {
    expect(page).toContain("color-scheme:light");
    expect(page).toContain("--accent:#b93c0b");
    const dark = pageOf(await shot(raw, { t: { ...t, chrome: "#16181c", border: "red;}body{display:none" } }));
    expect(dark).toContain("color-scheme:dark");
    expect(dark).not.toContain("red;}");
  });

  test("comes out the same in slices", async () => {
    let turns = 0;
    const one = await shot();
    expect(await pageInSlices(one, async () => void (turns += 1), 0)).toBe(pageOf(one));
    expect(turns).toBeGreaterThan(5);
  });

  test("says what goes in before it is saved, and leaves out what is not there", () => {
    const words = pageWords(readChart(JSON.stringify(raw)));
    expect(words.ask).toContain("Tide Tables");
    expect(words.detail).toContain(`all 9 files on ${data.levels.length} levels`);
    expect(words.detail).toContain("endpoints");
    expect(words.detail).toContain("the names they import, and the packages, programs and addresses they use");
    const small = pageWords(readChart(JSON.stringify({ ...raw, routes: [], files: raw.files.slice(0, 1) })));
    expect(small.detail).toContain("the one file");
    expect(small.detail).not.toContain("endpoints");
  });
});

describe("a page nobody can break into", () => {
  let nasty;
  beforeAll(async () => {
    nasty = pageOf(await shot(spoiled()));
  });

  test("has only its own scripts, whatever a name or a description holds", () => {
    expect(nasty.match(/<script\b[^>]*>/g)).toEqual(['<script type="application/json" id="chart">', '<script type="module" nonce="n0nce">']);
    expect(count(nasty, "</script>")).toBe(2);
    expect(nasty).not.toMatch(/<img|<!--|<svg onload/);
    expect(count(nasty, "<template")).toBe(count(nasty, "</template>"));
    expect(count(nasty, "</title>")).toBe(1);
    expect(count(nasty, "</style>")).toBe(1);
  });

  test("still says those names as they are", () => {
    const { name, levels } = dataIn(nasty);
    expect(name).toBe(`Tide ${NASTY[0]}`);
    expect(levels.length).toBe(data.levels.length);
    expect(nasty).toContain("&lt;/script&gt;&lt;script&gt;hacked()");
  });

  // WebKit crashes on U+2028 in an SVG's text.
  test("holds no line separator, control character or half an emoji", () => {
    expect(/[\u2028\u2029]|[^\P{Cc}\n]/u.test(nasty)).toBe(false);
    expect(nasty.isWellFormed()).toBe(true);
    expect(JSON.stringify(dataIn(nasty))).not.toMatch(/\\ud8|\\u0000/);
    expect(JSON.stringify(dataIn(nasty))).toContain("a b c d");
  });

  test("asks nothing of a network, and lets the browser hold it to that", () => {
    const [, policy] = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(nasty);
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("script-src 'nonce-n0nce'");
    expect(policy).not.toContain("unsafe");
    const urls = nasty.replaceAll("http://www.w3.org/2000/svg", "").match(/\b(?:https?|wss?):\/\/|\bfetch\(|XMLHttpRequest|@import|url\(/g);
    expect(urls).toBeNull();
  });

  test("has a script and styles that cannot end their own element", () => {
    expect(view).not.toContain("</script");
    expect(view).not.toContain("<!--");
    expect(view).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
    expect(style).not.toContain("</style");
  });
});

test("a level too big to draw lists its cards, each to pick and open as on a drawing", async () => {
  const { levels, chart } = await shot();
  const { numberOf } = cardNumbers();
  const { level } = levels[0];
  const list = listedLevelOf(level, numberOf);
  expect([...list.matchAll(/data-card="(\d+)"/g)].map(([, number]) => Number(number))).toEqual([...level.inside, ...level.outside].map((_card, index) => index));
  expect(list).toContain(chart.nodes.get("api").label);
});

test("parts in a ring or under a part that is gone keep their level", () => {
  const lost = readChart(JSON.stringify({ ...raw, nodes: raw.nodes.map((node) => (node.id === "api.routes" ? { ...node, parent: "gone" } : node)) }));
  expect(partsWithLevel(lost)).toContain("api.routes");
  const ring = readChart(JSON.stringify({ ...raw, nodes: raw.nodes.map((node) => (node.id === "api" ? { ...node, parent: "api.routes" } : node)) }));
  expect(new Set(partsWithLevel(ring)).size).toBe(partsWithLevel(ring).length);
  expect(partsWithLevel(ring)).toContain("api");
});

describe("moving around in the page", () => {
  const size = { width: 1000, height: 600 };

  test("opens a level at its width, readable, and whole on the next press", () => {
    expect(widthFit(size, { width: 900, height: 700 })).toEqual({ zoom: 0.9, x: 0, y: 0 });
    expect(widthFit(size, { width: 375, height: 500 }).zoom).toBe(0.75);
    expect(widthFit(size, { width: 1400, height: 700 })).toEqual({ zoom: 1, x: 200, y: 0 });
    const whole = wholeFit(size, { width: 375, height: 500 });
    expect(size.width * whole.zoom).toBeLessThanOrEqual(375);
    expect(whole.y).toBeGreaterThan(0);
  });

  test("keeps what is under the pointer in its place while it zooms", () => {
    const at = { x: 300, y: 200 };
    const before = { zoom: 1, x: 40, y: -30 };
    const after = zoomedAt(before, 1.5, at, 0.6);
    const under = (camera) => [(at.x - camera.x) / camera.zoom, (at.y - camera.y) / camera.zoom];
    under(after).forEach((value, index) => expect(value).toBeCloseTo(under(before)[index], 6));
    expect(zoomedAt(before, 9, at, 0.6).zoom).toBe(2);
    expect(zoomedAt(before, 0.01, at, 0.6).zoom).toBe(0.6);
    expect(zoomedAt({ ...before, zoom: 0.3 }, 0.2, at, 0.6).zoom).toBe(0.3);
  });

  test("never loses the chart out of view", () => {
    const view = { width: 800, height: 500 };
    expect(keptInView({ zoom: 1, x: -5000, y: 5000 }, size, view)).toEqual({ zoom: 1, x: -880, y: 380 });
  });

  test("brings a card picked from the details into view, and moves nothing for one in view", () => {
    const view = { width: 800, height: 500 };
    const camera = { zoom: 1, x: 0, y: 0 };
    expect(broughtIn(camera, { x: 100, y: 100, width: 200, height: 78 }, view)).toEqual(camera);
    const next = broughtIn(camera, { x: 760, y: 480, width: 200, height: 78 }, view);
    expect([next.x + 960, next.y + 558]).toEqual([776, 476]);
    expect(broughtIn({ ...camera, x: -500 }, { x: 100, y: 100, width: 200, height: 78 }, view).x).toBe(-76);
  });

  test("finds a level by its address, and the top for one it does not know", () => {
    const { levels } = data;
    levels.forEach((level, index) => expect(levelAt(levels, hashOf(level))).toBe(index));
    for (const hash of ["", "#", "#/gone", "#/%E0%A4%A", "#stage"]) expect(levelAt(levels, hash)).toBe(0);
    const odd = [{ part: null }, { part: 'a/b "<#%é' }];
    expect(levelAt(odd, hashOf(odd[1]))).toBe(1);
  });

  test("knows on the way up which card you came from, over more than one level too", () => {
    const deep = data.levels.findIndex((level) => level.trail.length === 3);
    const [top, middle] = data.levels[deep].trail;
    expect(cameFrom(data.levels, deep, middle)).toBe(deep);
    expect(cameFrom(data.levels, deep, top)).toBe(middle);
    expect(cameFrom(data.levels, top, deep)).toBeNull();
    expect(cameFrom(data.levels, deep, deep)).toBeNull();
  });

  test("tells what a card uses and what uses it", () => {
    const level = { lines: [[1, 2, "a"], [3, 1, "b"], [2, 3, "c"]] };
    expect(linksOf(level, 1)).toEqual({ uses: [{ card: 2, words: "a" }], usedBy: [{ card: 3, words: "b" }] });
  });
});
