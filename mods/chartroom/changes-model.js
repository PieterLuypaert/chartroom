import { grouped } from "./find.js";
import { baseName, lineage, partOfChange } from "./model.js";

const KINDS = ["new", "moved", "changed", "gone"];
const WORDS = { new: "new", moved: "moved", changed: "changed", gone: "removed" };
const MOST_ROWS = 20;

const wordsByLevel = new WeakMap();
const listByLevel = new WeakMap();

const kept = (map, key, make) => {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
};

export const changesWords = (count) => `${grouped(count)} change${count === 1 ? "" : "s"}`;

const countIn = (changes) => KINDS.reduce((sum, kind) => sum + (changes.get(kind)?.length ?? 0), 0);

function countWords(changes, mostKinds = KINDS.length) {
  const kinds = KINDS.filter((kind) => changes.has(kind));
  return kinds.length > mostKinds ? changesWords(countIn(changes)) : kinds.map((kind) => `${grouped(changes.get(kind).length)} ${WORDS[kind]}`).join(" · ");
}

function wordsOn(chart, card) {
  if (card.kind === "file") return WORDS[chart.changeOf.get(card.path)];
  return chart.changesIn.has(card.part) ? countWords(chart.changesIn.get(card.part), 2) : undefined;
}

export const wordsOnCards = (chart, level) => kept(wordsByLevel, level, () => new Map(level.inside.map((card) => [card.id, wordsOn(chart, card)]).filter(([, words]) => words)));

function rowOf(chart, focus, one) {
  const part = partOfChange(chart, one);
  const chain = lineage(chart, part);
  const under = focus === null ? chain : chain.slice(0, chain.indexOf(focus));
  const isGone = one.c === "gone";
  return {
    path: one.p, part, isGone, words: WORDS[one.c],
    label: (isGone ? one.name : chart.files.get(one.p)?.name) || baseName(one.p),
    where: under.reverse().map((id) => chart.nodes.get(id).label || id).join(" › ") || one.p.slice(0, Math.max(0, one.p.lastIndexOf("/"))),
    tip: one.from ? `${one.from} → ${one.p}` : one.p,
  };
}

export const listOn = (chart, level) => kept(listByLevel, level, () => {
  const changes = chart.changesIn.get(level.focus) ?? new Map();
  const count = countIn(changes);
  const rows = KINDS.flatMap((kind) => (changes.get(kind) ?? []).slice(0, MOST_ROWS)).slice(0, MOST_ROWS).map((one) => rowOf(chart, level.focus, one));
  return { count, words: countWords(changes), rows, more: count - rows.length };
});
