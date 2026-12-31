import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { layOutLevels } from "../draw/lay.js";
import { impactOf, impactOn } from "../mods/chartroom/impact-model.js";
import { nameOn } from "../mods/chartroom/card-names.js";
import { elkLevel, fromElk } from "../mods/chartroom/layout.js";
import { levelOf } from "../mods/chartroom/level-model.js";
import { widthOf } from "../mods/chartroom/letters.js";
import { readChart } from "../mods/chartroom/model.js";
import "./fake-gpui.js";

const { colored, escaped, fitted, iconsOf, pictureInSlices, pictureOf, symbolOf, wrapped } = await import("../mods/chartroom/picture.js");

const chart = readChart(readFileSync(new URL("./tide-tables.json", import.meta.url), "utf8"));
const t = { chrome: "#eae1d4", background: "#f1eae0", raised: "#faf5ec", selected: "#ddd2c0", border: "#dacfbe", foreground: "#1c1713", muted: "#6a5f53", dim: "#8a7f73", accent: "#b93c0b", done: "#2e6b1f" };
const ICON = '<svg\n  class="lucide"\n  xmlns="http://www.w3.org/2000/svg"\n  width="24"\n  height="24"\n  viewBox="0 0 24 24"\n  fill="none"\n  stroke="currentColor"\n  stroke-width="2"\n>\n  <path d="M4 4h16" />\n</svg>\n';
const cardsOf = (level) => [...level.inside, ...level.outside];
const layouts = {};

beforeAll(async () => {
  const levels = [[null, "RIGHT"], [null, "DOWN"], ["api", "DOWN"], ["api.routes", "RIGHT"]].map(([focus, direction]) => elkLevel(`${focus}:${direction}`, levelOf(chart, focus), direction));
  Object.assign(layouts, await layOutLevels(levels));
});

function shot(focus = null, direction = "DOWN", more = {}) {
  const level = levelOf(chart, focus);
  const part = focus === null ? null : chart.nodes.get(focus);
  return { t, level, elk: layouts[`${focus}:${direction}`], direction, name: part?.label ?? chart.name, part, summary: part?.summary ?? chart.summary, icons: new Map(iconsOf(cardsOf(level)).map((name) => [name, ICON])), mark: "chartroom-1234", ...more };
}

function tagsIn(xml) {
  const open = [];
  const all = [];
  let rest = xml;
  while (rest) {
    const at = rest.indexOf("<");
    const words = at < 0 ? rest : rest.slice(0, at);
    if (/&(?!(amp|lt|gt|quot);)|>/.test(words)) throw new Error(`loose sign in: ${words}`);
    if (at < 0) break;
    const [whole, close, name, attributes, end] = /^<(\/?)([\w-]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/.exec(rest.slice(at)) ?? [];
    if (!whole) throw new Error(`no tag: ${rest.slice(at, at + 80)}`);
    const pairs = [...attributes.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]);
    if (new Set(pairs.map(([key]) => key)).size !== pairs.length) throw new Error(`twice the same in: ${whole}`);
    if (close && open.pop() !== name) throw new Error(`closes nothing: ${whole}`);
    if (!close) all.push({ name, words: /^[^<]*/.exec(rest.slice(at + whole.length))[0], ...Object.fromEntries(pairs) });
    if (!close && !end) open.push(name);
    rest = rest.slice(at + whole.length);
  }
  if (open.length) throw new Error(`left open: ${open}`);
  return all;
}

const named = (tags, name) => tags.filter((one) => one.name === name);
const wordsIn = (tags) => named(tags, "text").map((one) => one.words);

describe("a level as a picture", () => {
  for (const [focus, direction] of [[null, "RIGHT"], [null, "DOWN"], ["api", "DOWN"], ["api.routes", "RIGHT"]]) {
    test(`holds every card and line of ${focus ?? "the whole app"} laid out ${direction}, inside its edges`, () => {
      const one = shot(focus, direction);
      const tags = tagsIn(pictureOf(one));
      const [root] = tags;
      const words = wordsIn(tags).join("\n");
      for (const card of cardsOf(one.level)) expect(words).toContain(escaped(card.label).slice(0, 8));
      const lines = named(tags, "path").map((path) => path.d).join("").match(/M/g)?.length ?? 0;
      expect(lines - named(tags, "symbol").length).toBe(one.level.lines.length);
      expect(named(tags, "circle").length).toBe(2 * one.level.lines.length);
      const top = Number(/translate\(\d+ ([\d.]+)\)/.exec(named(tags, "g").find((group) => group.transform).transform)[1]);
      for (const box of named(tags, "rect").slice(1)) {
        expect(Number(box.x) + Number(box.width) + 8).toBeLessThanOrEqual(Number(root.width));
        expect(Number(box.y) + Number(box.height) + top).toBeLessThanOrEqual(Number(root.height));
      }
      expect(Number(root.width)).toBe(Math.max(520, Math.ceil(one.elk.width + 16)));
    });
  }

  test("says what it shows: the kind, the name and the summary", () => {
    const words = wordsIn(tagsIn(pictureOf(shot("api"))));
    expect(words[0]).toMatch(/^server · \d+ cards$/);
    expect(words[1]).toBe(chart.nodes.get("api").label);
    expect(wordsIn(tagsIn(pictureOf(shot())))[0]).toMatch(/^the whole app · /);
  });

  test("says what is new in green on its cards and under its heading, and nothing without any", () => {
    for (const [focus, direction] of [[null, "RIGHT"], [null, "DOWN"], ["api.routes", "RIGHT"]]) {
      const [card] = levelOf(chart, focus).inside;
      const told = { changes: new Map([[card.id, "2 new"]]), about: "New since the last drawing", tone: "done" };
      const green = (more) => named(tagsIn(pictureOf(shot(focus, direction, more))), "text").filter((one) => one.fill === t.done).map((one) => one.words);
      expect(green(told)).toEqual(["New since the last drawing", "2 new"]);
      const impact = impactOn(chart, levelOf(chart, focus), impactOf(chart, card.id));
      expect(green({ ...told, about: "", impact })).toEqual([]);
      for (const none of [null, new Map()]) expect(pictureOf(shot(focus, direction, { changes: none }))).toBe(pictureOf(shot(focus, direction)));
    }
  });

  test("ends an endpoint's path in its room, before the number of the others", () => {
    const one = shot("api.routes", "RIGHT");
    const card = one.level.inside.find((each) => each.routes?.length);
    const drawnWith = (path, more) => {
      const routes = [{ ...card.routes[0], m: "GET", p: path }, ...Array.from({ length: more }, () => card.routes[0])];
      const tags = tagsIn(pictureOf({ ...one, level: { ...one.level, inside: one.level.inside.map((each) => (each === card ? { ...each, routes } : each)) } }));
      return { written: tags.find((tag) => tag["font-family"]?.includes("monospace") && tag.words.slice(0, 4) === path.slice(0, 4)), rest: tags.find((tag) => tag.words === `+${more}`) };
    };
    const right = one.elk.cards[card.id][0] + 236;
    for (const more of [0, 2]) {
      const { written, rest } = drawnWith("/file/attachments/{uid}/list/of/titles/:id", more);
      const end = Number(written.x) + written.words.length * 0.602 * 10.5;
      expect(written.words).toEndWith("…");
      expect(end).toBeLessThanOrEqual(more ? Number(rest.x) - 2 * 0.55 * 10.5 : right - 12);
      expect(end).toBeGreaterThan((more ? Number(rest.x) - 2 * 0.6 * 10.5 : right - 12) - 16);
      expect(drawnWith("/tides/:port/:id", more).written.words).toBe("/tides/:port/:id");
    }
  });

  test("draws the ground of a band's label under the lines and its words over them, both stepped aside", () => {
    const one = shot();
    const elk = one.elk;
    const [x] = Object.values(elk.cards).reduce((least, at) => (at[0] < least[0] ? at : least));
    const through = { ...elk, cards: { ...elk.cards }, lines: { ...elk.lines, [one.level.lines[0].key]: [[x + 8, 0], [x + 8, elk.height]] } };
    const tags = tagsIn(pictureOf({ ...one, elk: through }));
    const placed = (test) => tags.map((tag, index) => ({ ...tag, index })).filter(test);
    const lines = placed((tag) => tag.name === "path" && tag.stroke).map((tag) => tag.index);
    const grounds = placed((tag) => tag.name === "rect" && tag.height === "16" && tag.fill === t.chrome);
    const words = placed((tag) => tag.name === "text" && /^(Used by|Inside|Parts|Uses) \d+$/.test(tag.words));
    expect(words.length).toBeGreaterThan(1);
    expect(grounds.map((ground) => Number(ground.x) + 6)).toEqual(words.map((word) => expect.closeTo(Number(word.x), 1)));
    expect(words.some((word) => Number(word.x) > x + 8 + 6)).toBe(true);
    expect(Math.max(...grounds.map((ground) => ground.index))).toBeLessThan(Math.min(...lines));
    expect(Math.min(...words.map((word) => word.index))).toBeGreaterThan(Math.max(...lines));
  });

  test("writes a long name on two lines inside its card, and a short one as before", async () => {
    const level = levelOf(chart, null);
    const label = "Tide times and harbour depths";
    const service = level.inside.find((card) => card.kind === "external").id;
    const longer = { "n:api": label, [service]: "Mail that goes to everyone" };
    const long = Object.keys(longer);
    const renamed = { ...level, inside: level.inside.map((card) => (longer[card.id] ? { ...card, label: longer[card.id] } : card)) };
    for (const direction of ["DOWN", "RIGHT"]) {
      const { k: elk } = await layOutLevels([elkLevel("k", renamed, direction)]);
      const tags = tagsIn(pictureOf({ ...shot(null, direction), level: renamed, elk }));
      const wanted = fromElk(renamed, { ...elk, direction }).cards.filter((card) => long.includes(card.id)).flatMap((card) => card.names);
      const names = named(tags, "text").filter((one) => wanted.includes(one.words));
      expect(wanted.length).toBe(4);
      expect(names.map((one) => one.words)).toEqual(wanted);
      const [first, second, slim, under] = names.map((one) => Number(one.y));
      expect([second - first, under - slim]).toEqual([expect.closeTo(16, 1), expect.closeTo(15, 1)]);
      const next = named(tags, "text").find((one, index, all) => all[index - 1] === names[1]);
      expect(next.x).toBe(names[1].x);
      expect(Number(next.y) - second).toBeGreaterThan(18);
      const boxes = named(tags, "rect").map((box) => ({ x: Number(box.x), y: Number(box.y), w: Number(box.width), h: Number(box.height) })).filter((box) => box.w > 150 && box.w < 240 && box.h > 30);
      for (const one of names) {
        const [x, y, size] = [Number(one.x), Number(one.y), Number(one["font-size"])];
        const around = boxes.filter((box) => x > box.x && x + widthOf(one.words, size) < box.x + box.w && y - size > box.y && y + size / 3 < box.y + box.h);
        expect(around.length).toBe(1);
      }
    }
  });

  test("lights the picked card with its lines", () => {
    const one = shot(null, "DOWN", { selected: "n:api" });
    const touching = one.level.lines.filter((line) => line.from === "n:api" || line.to === "n:api").length;
    const tags = tagsIn(pictureOf(one));
    expect(touching).toBeGreaterThan(0);
    expect(named(tags, "circle").filter((ring) => ring.stroke === t.accent).length).toBe(2 * touching);
    expect(named(tags, "rect").filter((box) => box.fill === t.selected && box.stroke === t.accent).length).toBe(1);
    expect(named(tagsIn(pictureOf(shot())), "circle").filter((ring) => ring.stroke === t.accent)).toEqual([]);
  });

  test("shows an impact as the chart does: its steps, its files, and the rest dimmed", () => {
    const one = shot(null, "DOWN", { selected: "n:api", about: "Impact of Tide API" });
    const impact = impactOn(chart, one.level, impactOf(chart, "n:api"));
    const tags = tagsIn(pictureOf({ ...one, impact }));
    const words = wordsIn(tags);
    expect(impact.cards.size).toBeGreaterThan(0);
    expect(words).toContain("Impact of Tide API");
    expect(words.filter((word) => /^\d+$/.test(word)).length).toBe([...impact.cards.keys()].filter((id) => !impact.sources.has(id)).length);
    expect(named(tags, "g").filter((group) => group.opacity === "0.35").length).toBe(cardsOf(one.level).filter((card) => !impact.cards.has(card.id) && !impact.sources.has(card.id)).length);
  });

  test("writes a see-through color as a color and its share, which every reader of SVG knows", () => {
    expect(colored("fill", "#b93c0b40")).toBe('fill="#b93c0b" fill-opacity="0.251"');
    expect(colored("fill", "#b93c0b")).toBe('fill="#b93c0b"');
    const one = shot(null, "DOWN", { selected: "n:api" });
    expect(pictureOf({ ...one, impact: impactOn(chart, one.level, impactOf(chart, "n:api")) })).not.toMatch(/"#[0-9a-f]{8}"/i);
  });

  test("stays a valid file whatever a name or a summary holds", () => {
    const one = shot();
    const odd = 'a <b>&amp; "c" \u0000\u0007\u001b\u2028\u2029 \ud83c ]]> 潮汐 🌊 --';
    const level = { ...one.level, inside: one.level.inside.map((card) => ({ ...card, label: odd, summary: odd })) };
    for (const direction of ["RIGHT", "DOWN"]) {
      const svg = pictureOf({ ...one, level, elk: layouts[`null:${direction}`], direction, name: odd, summary: odd, about: odd, mark: odd });
      expect(() => tagsIn(svg)).not.toThrow();
      expect(svg).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u2028\u2029]/);
      expect(svg.isWellFormed()).toBe(true);
      expect(svg).toContain("🌊");
    }
  });

  test("is drawn without an icon Herdr no longer has", () => {
    const tags = tagsIn(pictureOf(shot(null, "DOWN", { icons: new Map([["chevron-right", null]]) })));
    expect(named(tags, "use").filter((use) => use.href !== "#chevron-right")).toEqual([]);
    expect(wordsIn(tags).length).toBeGreaterThan(5);
  });

  test("comes out the same in slices", async () => {
    let pauses = 0;
    const one = shot(null, "RIGHT", { selected: "n:api" });
    expect(await pictureInSlices(one, async () => void (pauses += 1), 0)).toBe(pictureOf(one));
    expect(pauses).toBeGreaterThan(cardsOf(one.level).length - 1);
  });
});

describe("what goes into it", () => {
  test("takes an icon over with its look, and none of what the picture sets itself", () => {
    expect(symbolOf("folder", ICON)).toBe('<symbol id="folder" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16" /></symbol>');
    expect(symbolOf("odd", '<svg xmlns:xlink="x" id="mine" viewBox="0 0 1 1"><g/></svg>')).toBe('<symbol id="odd" viewBox="0 0 1 1"><g/></symbol>');
    expect(symbolOf("gone", null)).toBe("");
  });

  test("cuts a text only where it does not fit", () => {
    expect(fitted("Tides", 200, 13)).toBe("Tides");
    const cut = fitted("A very long name of a part", 80, 13);
    expect(cut).toMatch(/^A very.*…$/);
    expect(widthOf(cut, 13)).toBeLessThanOrEqual(80);
    expect(fitted("🌊🌊🌊🌊🌊🌊", 40, 13)).toBe("🌊🌊…");
  });

  // How wide the widest of San Francisco, Helvetica Neue, Arial and Inter writes them at 13px.
  const WIDEST = {
    Cyrillic: { "Аутентификация": 109, "пользователей": 98, "Щит и ширма журнала": 147, "Подписки и платежи": 135 },
    Greek: { "Πληρωμές πελατών": 123, "Ωράριο δρομολογίων": 133 },
    Latin: { Authentication: 91 },
  };
  for (const [alphabet, names] of Object.entries(WIDEST)) {
    test(`takes ${alphabet} letters about as wide as they are, so a name that fits is written whole`, () => {
      for (const [name, width] of Object.entries(names)) {
        expect(fitted(name, width * 1.06, 13)).toBe(name);
        expect(widthOf(name, 13)).toBeGreaterThan(width * 0.96);
      }
    });
  }

  test("writes a name in Cyrillic or Greek whole on its card, and keeps one in Chinese, Japanese or Korean inside it", () => {
    const at = (label) => nameOn({ label, isOpenable: false }, 218, false);
    const room = 218 - 57;
    for (const label of ["Аутентификация пользователей", "Επεξεργασία παραγγελιών"]) expect([at(label).lines.join(" "), at(label).isCut]).toEqual([label, false]);
    for (const label of ["潮汐時刻表和港口清單的頁面與設定", "港の船と潮の時刻表の画面と設定", "항구의배와조수시간표화면과설정"]) {
      expect(at(label).isCut).toBe(true);
      const written = fitted(label, room, 13);
      expect([written.endsWith("…"), Array.from(written).length - 1 <= room / 13]).toEqual([true, true]);
    }
  });

  test("wraps a summary between words, and cuts a word longer than a line", () => {
    const lines = wrapped("Shows when it is high and low water in every harbour", 120, 13);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.join(" ")).toBe("Shows when it is high and low water in every harbour");
    for (const line of lines) expect(widthOf(line, 13)).toBeLessThanOrEqual(120);
    expect(wrapped("a".repeat(60), 120, 13)[0]).toEndWith("…");
    expect(wrapped("", 120, 13)).toEqual([]);
  });

  test("wraps a summary in Chinese or Japanese between two letters, never before a mark that closes", () => {
    for (const [summary, count] of [
      ["这个应用让餐厅接收网上的订单，并把它们发送到厨房。顾客可以查看菜单、选择餐点、在线付款（或者到店付款），然后看到什么时候可以来取。", 5],
      ["港の潮の時刻を調べて、「出港」の時間を決めるためのアプリです。船長は港のページで、満潮・干潮をいつでも確認できます。", 5],
      ["一个使用 React 和 PostgreSQL 的应用，用来管理订单。", 3],
    ]) {
      const lines = wrapped(summary, 170, 13);
      expect(lines.length).toBeGreaterThanOrEqual(count);
      expect(lines.join("").replaceAll(" ", "")).toBe(summary.replaceAll(" ", ""));
      for (const line of lines) expect([line, widthOf(line, 13) <= 170, /^[、。，）」・ー]/.test(line), /[（「]$/.test(line)]).toEqual([line, true, false, false]);
    }
  });
});
