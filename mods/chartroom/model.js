export const SCHEMAS = ["chartroom/chart@1"];

const MAX_DEPTH = 64;

const push = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
};
const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);

// Herdr stops a script that runs longer than about 50 ms in a render.
const SLICE_MS = 20;
export function sliceClock(sliceMs = SLICE_MS) {
  let start = Date.now();
  return { isDue: () => Date.now() - start >= sliceMs, restart: () => (start = Date.now()) };
}

export function straight(steps) {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export async function inSlices(steps, pause) {
  let step = steps.next();
  while (!step.done) {
    await pause();
    step = steps.next();
  }
  return step.value;
}

export const readChart = (text) => straight(chartSteps(text));
export const readChartInSlices = (text, pause, sliceMs) => inSlices(chartSteps(text, sliceMs), pause);

function* chartSteps(text, sliceMs) {
  const clock = sliceClock(sliceMs);
  const graph = yield* graphSteps(text, clock);
  if (!SCHEMAS.includes(graph?.schema)) throw new Error(`the chart is ${graph?.schema ?? "in an unknown format"}, and the Chartroom reads ${SCHEMAS.join(" and ")}`);
  return yield* indexSteps(graph, clock);
}

function* graphSteps(text, clock) {
  try {
    const first = text.indexOf("\n");
    const second = text.indexOf("\n", first + 1);
    if (first < 1 || text[first - 1] !== "," || !/^"\w+":\[$/.test(text.slice(first + 1, second))) return JSON.parse(text);
    const graph = JSON.parse(`${text.slice(0, first - 1)}}`);
    let list = null;
    for (let at = first + 1; at < text.length; ) {
      const next = text.indexOf("\n", at);
      const end = next === -1 ? text.length : next;
      const line = text.slice(at, end);
      at = end + 1;
      const opened = /^"(\w+)":\[$/.exec(line);
      if (opened) list = graph[opened[1]] = [];
      else if (line === "]," || line === "]}") list = null;
      else list.push(JSON.parse(line.endsWith(",") ? line.slice(0, -1) : line));
      if (clock.isDue()) {
        yield;
        clock.restart();
      }
    }
    return graph;
  } catch (error) {
    throw new Error(`the chart is not valid JSON (${error.message})`);
  }
}

function* indexSteps(graph, clock) {
  const nodeList = graph.nodes ?? [];
  const nodes = new Map(nodeList.map((node) => [node.id, node]));
  const children = new Map();
  for (const node of nodeList) push(children, node.parent ?? null, node.id);
  const files = new Map();
  const filesOf = new Map();
  for (const file of graph.files ?? []) {
    files.set(file.p, file);
    push(filesOf, file.n, file.p);
    if (clock.isDue()) {
      yield;
      clock.restart();
    }
  }
  const routes = graph.routes ?? [];
  const routesOf = new Map();
  routes.forEach((route, index) => push(routesOf, route.f, index));
  const name = graph.project?.name || graph.meta?.rootName || "This app";
  const chart = { name, summary: graph.project?.summary ?? "", meta: graph.meta ?? {}, nodes, children, files, filesOf, routes, routesOf, links: graph.links ?? [] };
  chart.linksUnder = yield* linksUnderSteps(chart, clock);
  Object.assign(chart, yield* endsSteps(chart, clock));
  return chart;
}

function* endsSteps(chart, clock) {
  const users = new Map();
  const used = new Map();
  for (const link of chart.links) {
    const a = endOf(chart, link.a);
    const b = endOf(chart, link.b);
    if (a && b && a !== b) {
      push(users, b, { ref: a, via: link });
      push(used, a, { ref: b, via: link });
    }
    if (clock.isDue()) {
      yield;
      clock.restart();
    }
  }
  return { users, used };
}

function endOf(chart, ref) {
  const spot = spotOf(chart, ref);
  if (!spot) return null;
  return spot.file ? `f:${spot.file}` : `n:${spot.node}`;
}

function* linksUnderSteps(chart, clock) {
  const chains = new Map();
  const chainOf = (ref) => {
    const node = spotOf(chart, ref)?.node;
    if (node == null) return [];
    if (!chains.has(node)) chains.set(node, lineage(chart, node));
    return chains.get(node);
  };
  const under = new Map();
  for (const link of chart.links) {
    const from = chainOf(link.a);
    for (const part of from) push(under, part, link);
    for (const part of chainOf(link.b)) if (!from.includes(part)) push(under, part, link);
    if (clock.isDue()) {
      yield;
      clock.restart();
    }
  }
  return under;
}

export function projectsOf(spaceList, pickedFolders) {
  const out = [];
  const keys = new Set();
  const add = (project) => {
    const key = `${project.on ?? ""}:${project.folder}`;
    if (!project.folder || keys.has(key)) return;
    keys.add(key);
    out.push({ ...project, key });
  };
  for (const space of spaceList) add({ label: space.name, folder: space.folder, on: space.machine ?? null, space: space.id });
  for (const folder of pickedFolders) add({ label: baseName(folder), folder, on: null, space: null });
  return out;
}

export function pickerItems(projects) {
  const items = [];
  let heading = null;
  projects.forEach((project, index) => {
    const label = project.space === null ? "Folders" : "Spaces";
    if (label !== heading) items.push({ kind: "heading", label });
    heading = label;
    items.push({ kind: "project", project, row: index + 1 });
  });
  return items;
}

function lineage(chart, id) {
  const out = [];
  for (let at = id; at != null && chart.nodes.has(at) && out.length < MAX_DEPTH; at = chart.nodes.get(at).parent ?? null) out.push(at);
  return out;
}

function spotOf(chart, ref) {
  if (typeof ref !== "string") return null;
  const [kind, rest] = [ref.slice(0, 2), ref.slice(2)];
  if (kind === "n:") return chart.nodes.has(rest) ? { node: rest, file: null } : null;
  const path = kind === "f:" ? rest : kind === "r:" ? chart.routes[Number(rest)]?.f : null;
  const file = path ? chart.files.get(path) : null;
  return file ? { node: file.n, file: file.p } : null;
}

function cardsOn(chart, focus) {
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

export const impactOf = (chart, ref, options = {}) => straight(impactSteps(chart, ref, options));
export const impactInSlices = (chart, ref, options, pause, sliceMs) => inSlices(impactSteps(chart, ref, options, sliceMs), pause);

function* impactSteps(chart, ref, { direction = "usedBy" } = {}, sliceMs) {
  const clock = sliceClock(sliceMs);
  const next = direction === "uses" ? chart.used : chart.users;
  const sources = sourcesOf(chart, ref);
  const affected = new Map();
  const groups = new Map();
  let ring = [...sources];
  for (let steps = 1; ring.length; steps += 1) {
    const reached = [];
    for (const at of ring) {
      for (const one of next.get(at) ?? []) {
        if (sources.has(one.ref) || affected.has(one.ref)) continue;
        affected.set(one.ref, { steps, from: at, via: one.via });
        reached.push(one.ref);
        const part = partOfEnd(chart, one.ref);
        const group = groups.get(part) ?? { steps, files: 0, refs: [] };
        if (one.ref.startsWith("f:")) group.files += 1;
        group.refs.push([one.ref, steps]);
        groups.set(part, group);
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
  return { source: ref, direction, sources, affected, groups, sourceGroups, counts };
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
  return { cards, sources, lines, elsewhere: away, counts: isAll ? impact.counts : counts };
}

function endLabel(chart, end) {
  if (end.startsWith("f:")) {
    const path = end.slice(2);
    return chart.files.get(path)?.name || baseName(path);
  }
  return chart.nodes.get(end.slice(2))?.label || end.slice(2);
}

export function impactChain(chart, impact, ref) {
  const out = [];
  for (let at = ref; at && out.length <= MAX_DEPTH * 64; at = impact.affected.get(at)?.from) {
    out.push(endLabel(chart, at));
    if (!impact.affected.has(at)) break;
  }
  return out;
}

const stepWords = (steps) => (steps === 1 ? "Directly" : steps === 2 ? "Through one more" : `Through ${steps - 1} more`);

export function impactSection(chart, level, impact, { directOnly = false } = {}) {
  const on = impactOn(chart, level, impact, { steps: directOnly ? 1 : Infinity });
  const cardsById = new Map([...level.inside, ...level.outside].map((card) => [card.id, card]));
  const cardOf = cardsOn(chart, level.focus);
  const label = endLabel(chart, endOf(chart, impact.source) ?? impact.source);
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

export function cardIdOn(chart, focus, ref) {
  const at = focus !== null && chart.nodes.has(focus) ? focus : null;
  return cardsOn(chart, at)(ref)?.id ?? null;
}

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
