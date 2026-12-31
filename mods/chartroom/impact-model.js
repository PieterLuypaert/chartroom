import { straight, inSlices, sliceClock } from "./slices.js";
import { push, endOf, baseName, lineage, MAX_DEPTH } from "./model.js";
import { cardsOn, trailOf } from "./level-model.js";

export const impactOf = (chart, ref, options = {}) => straight(impactSteps(chart, ref, options));

export const impactInSlices = (chart, ref, options, pause, sliceMs) => inSlices(impactSteps(chart, ref, options, sliceMs), pause);

// A link the scan found joins files, one your Claude added joins two parts. The chart cannot tell which file in a part that one is about, so
// it goes on from each of them. Those files are only assumed: one counts when a line of its own leads to it.
function* impactSteps(chart, ref, { direction = "usedBy" } = {}, sliceMs) {
  const clock = sliceClock(sliceMs);
  const next = direction === "uses" ? chart.used : chart.users;
  const sources = sourcesOf(chart, ref);
  const affected = new Map();
  const passed = new Map();
  const groups = new Map();
  const around = new Map();
  const partsAround = (end) => {
    const part = partOfEnd(chart, end);
    if (!around.has(part)) around.set(part, lineage(chart, part).map((id) => `n:${id}`));
    return around.get(part);
  };
  const own = new Set([...sources].flatMap(partsAround));
  const walked = new Set();
  // How deep the part is that each file was assumed for. The parts around a file lie in each other, so a deeper one leaves out less.
  const assumed = new Map();
  const goOn = (ring, at, from, within = null) => {
    if (!next.has(at) || walked.has(at)) return;
    if (!within) walked.add(at);
    else {
      const depth = partsAround(within).length;
      if (assumed.get(at) >= depth) return;
      assumed.set(at, depth);
    }
    ring.push([at, from, within]);
  };
  const goOnFrom = (ring, end) => {
    for (const at of [end, ...partsAround(end)]) goOn(ring, at, end);
  };
  let ring = [];
  for (const end of sources) goOnFrom(ring, end);
  for (let steps = 1; ring.length; steps += 1) {
    const reached = [];
    for (const [at, from, within] of ring) {
      for (const one of next.get(at)) {
        if (sources.has(one.ref) || affected.has(one.ref) || passed.has(one.ref) || (within && partsAround(one.ref).includes(within))) continue;
        if (own.has(one.ref)) passed.set(one.ref, { from });
        else {
          affected.set(one.ref, { steps, from, via: one.via });
          const part = partOfEnd(chart, one.ref);
          const group = groups.get(part) ?? { steps, files: 0, refs: [] };
          if (one.ref.startsWith("f:")) group.files += 1;
          group.refs.push([one.ref, steps]);
          groups.set(part, group);
        }
        goOnFrom(reached, one.ref);
        if (one.ref.startsWith("n:")) for (const inside of sourcesOf(chart, one.ref)) goOn(reached, inside, one.ref, one.ref);
      }
      if (clock.isDue()) {
        yield;
        clock.restart();
      }
    }
    ring = reached;
  }
  const sourceGroups = new Map();
  for (const end of sources) push(sourceGroups, partOfEnd(chart, end), end);
  const counts = { parts: groups.size, files: [...groups.values()].reduce((sum, group) => sum + group.files, 0) };
  return { source: ref, direction, sources, affected, passed, groups, sourceGroups, counts };
}

const partOfEnd = (chart, end) => (end.startsWith("f:") ? chart.files.get(end.slice(2)).n : end.slice(2));

function sourcesOf(chart, ref) {
  const sources = new Set();
  const end = endOf(chart, ref);
  if (!end) return sources;
  sources.add(end);
  if (end.startsWith("n:")) {
    const parts = new Set([end.slice(2)]);
    for (const part of parts) {
      sources.add(`n:${part}`);
      for (const path of chart.filesOf.get(part) ?? []) sources.add(`f:${path}`);
      for (const child of chart.children.get(part) ?? []) parts.add(child);
    }
  }
  return sources;
}

export function impactOn(chart, level, impact, { steps: most = Infinity } = {}) {
  const cardOf = cardsOn(chart, level.focus);
  const shown = new Set([...level.inside, ...level.outside].map((card) => card.id));
  const onLevel = (ref) => {
    const card = cardOf(ref);
    return card && shown.has(card.id) ? card.id : null;
  };
  const ends = (part, refs) => (part === level.focus ? refs : [`n:${part}`]);
  const sources = new Set();
  for (const [part, refs] of impact.sourceGroups) for (const ref of ends(part, refs)) if (onLevel(ref)) sources.add(onLevel(ref));
  const cards = new Map();
  const elsewhere = new Map();
  const isAll = most === Infinity;
  const counts = { parts: 0, files: 0 };
  const fileCount = (refs) => refs.reduce((sum, [ref]) => sum + (ref.startsWith("f:") ? 1 : 0), 0);
  const place = (id, key, refs, files) => {
    if (id && sources.has(id)) return;
    const [into, at] = id ? [cards, id] : [elsewhere, key];
    const [ref, steps] = refs[0];
    const one = into.get(at) ?? (id ? { steps, files: 0, ref, refs: [] } : { part: key, steps, files: 0, ref, refs: [] });
    if (steps < one.steps) Object.assign(one, { steps, ref });
    one.files += files;
    one.refs.push(refs);
    into.set(at, one);
  };
  for (const [part, group] of impact.groups) {
    if (group.steps > most) continue;
    const refs = isAll ? group.refs : group.refs.filter(([, steps]) => steps <= most);
    const files = isAll ? group.files : fileCount(refs);
    counts.parts += 1;
    counts.files += files;
    if (part === level.focus) for (const one of refs) place(onLevel(one[0]), part, [one], fileCount([one]));
    else place(onLevel(`n:${part}`), part, refs, files);
  }
  const stepsOf = (id) => (sources.has(id) ? 0 : cards.get(id)?.steps ?? null);
  const isUsedBy = impact.direction !== "uses";
  const lines = new Set(level.lines.filter((line) => {
    const [from, to] = [stepsOf(line.from), stepsOf(line.to)];
    return from !== null && to !== null && (isUsedBy ? from > to : to > from);
  }).map((line) => line.key));
  const away = [...elsewhere.values()].sort((a, b) => a.steps - b.steps || a.part.localeCompare(b.part));
  return { cards, sources, lines, isUsedBy, elsewhere: away, counts: isAll ? impact.counts : counts };
}

function endLabel(chart, end) {
  if (end.startsWith("f:")) {
    const path = end.slice(2);
    return chart.files.get(path)?.name || baseName(path);
  }
  return chart.nodes.get(end.slice(2))?.label || end.slice(2);
}

export const sourceLabel = (chart, { source }) => endLabel(chart, endOf(chart, source) ?? source);

export function impactChain(chart, impact, ref) {
  const out = [];
  for (let at = ref; at && out.length <= MAX_DEPTH * 64; at = (impact.affected.get(at) ?? impact.passed.get(at))?.from) out.push(endLabel(chart, at));
  return out;
}

const stepWords = (steps) => (steps === 1 ? "Directly" : steps === 2 ? "Through one more" : `Through ${steps - 1} more`);

export function impactSection(chart, level, impact, { directOnly = false } = {}) {
  const on = impactOn(chart, level, impact, { steps: directOnly ? 1 : Infinity });
  const cardsById = new Map([...level.inside, ...level.outside].map((card) => [card.id, card]));
  const cardOf = cardsOn(chart, level.focus);
  const label = sourceLabel(chart, impact);
  let tests = null;
  const toTests = (files) => (tests = { parts: (tests?.parts ?? 0) + 1, files: (tests?.files ?? 0) + files });
  const through = (id, ref) => {
    const from = impact.affected.get(ref).from;
    const card = cardOf(from);
    return card && cardsById.has(card.id) && card.id !== id && !on.sources.has(card.id) ? cardsById.get(card.id).label : endLabel(chart, from);
  };
  const carries = (refs) => {
    const carried = new Set();
    for (const list of refs) for (const [ref, steps] of list) if (steps === 1) for (const word of linkWords(impact.affected.get(ref).via)) carried.add(word);
    return [...carried];
  };
  const groups = new Map();
  for (const [id, one] of on.cards) {
    const card = cardsById.get(id);
    if (card.kind === "test") {
      toTests(one.files);
      continue;
    }
    const row = { id, label: card.label, kind: card.kind, steps: one.steps, files: one.files, ref: one.ref, chain: impactChain(chart, impact, one.ref) };
    if (one.steps === 1) row.carries = carries(one.refs);
    else row.through = through(id, one.ref);
    push(groups, one.steps, row);
  }
  const elsewhere = [];
  for (const one of on.elsewhere) {
    if (chart.nodes.get(one.part)?.kind === "test") {
      toTests(one.files);
      continue;
    }
    const where = chart.nodes.has(one.part) ? trailOf(chart, one.part).map((step) => step.label).slice(1).join(" › ") : one.part;
    elsewhere.push({ part: one.part, where, steps: one.steps, files: one.files, ref: one.ref, chain: impactChain(chart, impact, one.ref) });
  }
  const byFiles = (a, b) => b.files - a.files || a.label.localeCompare(b.label);
  return {
    title: impact.direction === "uses" ? `What ${label} relies on` : `Impact of ${label}`,
    direction: impact.direction,
    counts: on.counts,
    groups: [...groups].sort(([a], [b]) => a - b).map(([steps, rows]) => ({ steps, label: stepWords(steps), rows: rows.sort(byFiles) })),
    elsewhere,
    tests,
  };
}

const linkWords = (link) => (link.labels?.length ? link.labels : link.names ?? []);
