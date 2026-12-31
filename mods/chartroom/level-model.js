import { lineage, spotOf, baseName } from "./model.js";
import { straight, inSlices, sliceClock } from "./slices.js";

export function cardsOn(chart, focus) {
  const around = new Set(focus === null ? [] : lineage(chart, focus));
  const byPart = new Map();
  const byRef = new Map();
  const cardOf = (spot) => {
    if (!spot) return null;
    if (focus !== null && spot.node === focus) return spot.file ? { id: `f:${spot.file}`, isInside: true } : null;
    if (!byPart.has(spot.node)) byPart.set(spot.node, partCardOn(chart, focus, around, spot.node));
    return byPart.get(spot.node);
  };
  return (ref) => {
    let card = byRef.get(ref);
    if (card === undefined) {
      card = cardOf(spotOf(chart, ref));
      byRef.set(ref, card);
    }
    return card;
  };
}

function partCardOn(chart, focus, around, part) {
  const chain = lineage(chart, part);
  if (focus === null) return chain.length ? { id: `n:${chain.at(-1)}`, isInside: true } : null;
  const at = chain.indexOf(focus);
  if (at > 0) return { id: `n:${chain[at - 1]}`, isInside: true };
  const beside = chain.find((id) => {
    const parent = chart.nodes.get(id).parent ?? null;
    return parent === null || around.has(parent);
  });
  return beside ? { id: `n:${beside}`, isInside: false } : null;
}

function partCard(chart, id, isInside) {
  const node = chart.nodes.get(id);
  const isOpenable = (chart.children.get(id)?.length ?? 0) + (chart.filesOf.get(id)?.length ?? 0) > 0;
  return { id: `n:${id}`, part: id, kind: node.kind ?? "misc", label: node.label || id, summary: node.summary ?? "", stats: node.stats ?? {}, isOpenable, isInside };
}

function fileCard(chart, path) {
  const file = chart.files.get(path);
  const routes = (chart.routesOf.get(path) ?? []).map((index) => chart.routes[index]);
  return { id: `f:${path}`, kind: "file", label: file.name || baseName(path), summary: file.d ?? "", path, loc: file.loc ?? 0, routes, isOpenable: false, isInside: true };
}

export function trailOf(chart, focus) {
  const parts = lineage(chart, focus).reverse().map((id) => ({ part: id, label: chart.nodes.get(id).label || id }));
  return [{ part: null, label: chart.name }, ...parts];
}

const levelsByChart = new WeakMap();

const levelsOf = (chart) => {
  if (!levelsByChart.has(chart)) levelsByChart.set(chart, new Map());
  return levelsByChart.get(chart);
};

const levelAt = (chart, focus) => (focus !== null && chart.nodes.has(focus) ? focus : null);

export const isLevelReady = (chart, focus) => levelsOf(chart).has(levelAt(chart, focus));

export function levelOf(chart, focus = null) {
  const at = levelAt(chart, focus);
  const levels = levelsOf(chart);
  if (!levels.has(at)) levels.set(at, straight(levelSteps(chart, at)));
  return levels.get(at);
}

export async function levelInSlices(chart, focus, pause, sliceMs) {
  const at = levelAt(chart, focus);
  const levels = levelsOf(chart);
  if (!levels.has(at)) {
    const level = await inSlices(levelSteps(chart, at, sliceMs), pause);
    if (!levels.has(at)) levels.set(at, level);
  }
  return levels.get(at);
}

function* levelSteps(chart, at, sliceMs) {
  const clock = sliceClock(sliceMs);
  const inside = [
    ...(chart.children.get(at) ?? []).map((id) => partCard(chart, id, true)),
    ...(at === null ? [] : (chart.filesOf.get(at) ?? []).map((path) => fileCard(chart, path))),
  ];
  const cardOf = cardsOn(chart, at);
  const lines = new Map();
  const outside = new Map();
  for (const link of at === null ? chart.links : chart.linksUnder.get(at) ?? []) {
    if (clock.isDue()) {
      yield;
      clock.restart();
    }
    const from = cardOf(link.a);
    const to = cardOf(link.b);
    if (!from || !to || from.id === to.id || (!from.isInside && !to.isInside)) continue;
    for (const end of [from, to]) if (!end.isInside) outside.set(end.id, outside.get(end.id) ?? { usesIn: false, isUsed: false });
    if (!from.isInside) outside.get(from.id).usesIn = true;
    if (!to.isInside) outside.get(to.id).isUsed = true;
    addLine(lines, from.id, to.id, link);
  }
  const outsideCards = [...outside].map(([id, ends]) => ({ ...partCard(chart, id.slice(2), false), side: ends.isUsed ? "below" : "above" }));
  return { focus: at, trail: trailOf(chart, at), inside, outside: outsideCards, lines: [...lines.values()] };
}

function addLine(lines, from, to, link) {
  const key = `${from}>${to}`;
  const line = lines.get(key) ?? { key, from, to, weight: 0, labels: [] };
  line.weight += link.w ?? 1;
  for (const label of link.labels ?? link.names ?? []) if (!line.labels.includes(label)) line.labels.push(label);
  lines.set(key, line);
}

export function detailsOf(level, id) {
  const cards = new Map([...level.inside, ...level.outside].map((card) => [card.id, card]));
  const card = cards.get(id);
  if (!card) return null;
  const uses = level.lines.filter((line) => line.from === id).map((line) => ({ card: cards.get(line.to), line }));
  const usedBy = level.lines.filter((line) => line.to === id).map((line) => ({ card: cards.get(line.from), line }));
  return { card, uses, usedBy };
}

export function cardIdOn(chart, focus, ref) {
  const at = focus !== null && chart.nodes.has(focus) ? focus : null;
  return cardsOn(chart, at)(ref)?.id ?? null;
}

// A part without a line to a level has no card there. A level that is not worked out yet cannot tell.
export function cardIdsOn(chart, focus, refs) {
  const ids = new Set(refs.map((ref) => cardIdOn(chart, focus, ref)).filter(Boolean));
  if (!ids.size || !isLevelReady(chart, focus)) return ids;
  const { inside, outside } = levelOf(chart, focus);
  const shown = new Set([...inside, ...outside].map((card) => card.id));
  return new Set([...ids].filter((id) => shown.has(id)));
}

export const levelWith = (chart, ref) => (ref.startsWith("f:") ? chart.files.get(ref.slice(2))?.n : chart.nodes.get(ref.slice(2))?.parent) ?? null;

export function revOf(chart, ref) {
  if (typeof ref !== "string") return null;
  const card = ref.startsWith("n:") ? chart.nodes.get(ref.slice(2)) : ref.startsWith("f:") ? chart.files.get(ref.slice(2)) : null;
  return card?.rev ?? null;
}

export function isExplanationCurrent(chart, record) {
  const rev = revOf(chart, record.card);
  if (rev && record.rev) return record.rev === rev;
  return record.chart === (chart.meta?.generatedAt ?? null);
}
