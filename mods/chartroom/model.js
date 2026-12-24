import { straight, inSlices, sliceClock } from "./slices.js";

export const SCHEMAS = ["chartroom/chart@1"];

export const MAX_DEPTH = 64;

export const push = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
};

export const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);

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
  const chart = { name, summary: graph.project?.summary ?? "", meta: graph.meta ?? {}, nodes, children, files, filesOf, routes, routesOf, links: graph.links ?? [], changes: graph.changes ?? [] };
  chart.linksUnder = yield* linksUnderSteps(chart, clock);
  Object.assign(chart, yield* endsSteps(chart, clock));
  Object.assign(chart, yield* changesSteps(chart, clock));
  return chart;
}

export const partOfChange = (chart, one) => (one.c === "gone" ? one.n : chart.files.get(one.p)?.n) ?? null;

function* changesSteps(chart, clock) {
  const chains = new Map();
  const changesIn = new Map();
  const changeOf = new Map();
  for (const one of chart.changes) {
    const part = partOfChange(chart, one);
    if (!chains.has(part)) chains.set(part, [null, ...lineage(chart, part)]);
    for (const id of chains.get(part)) {
      if (!changesIn.has(id)) changesIn.set(id, new Map());
      push(changesIn.get(id), one.c, one);
    }
    changeOf.set(one.p, one.c);
    if (clock.isDue()) {
      yield;
      clock.restart();
    }
  }
  return { changesIn, changeOf };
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

export function endOf(chart, ref) {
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

export function lineage(chart, id) {
  const out = [];
  for (let at = id; at != null && chart.nodes.has(at) && out.length < MAX_DEPTH; at = chart.nodes.get(at).parent ?? null) out.push(at);
  return out;
}

export function spotOf(chart, ref) {
  if (typeof ref !== "string") return null;
  const [kind, rest] = [ref.slice(0, 2), ref.slice(2)];
  if (kind === "n:") return chart.nodes.has(rest) ? { node: rest, file: null } : null;
  const path = kind === "f:" ? rest : kind === "r:" ? chart.routes[Number(rest)]?.f : null;
  const file = path ? chart.files.get(path) : null;
  return file ? { node: file.n, file: file.p } : null;
}
