import ELK from "elkjs/lib/elk-api.js";
import { areBandsApart, joinedIn, PADDING, SPACING, withLoose } from "./loose-cards.js";

const SIDES = { RIGHT: ["EAST", "WEST"], DOWN: ["SOUTH", "NORTH"] };

function graphOf(level, isWhole = false) {
  const [outSide, inSide] = SIDES[level.direction] ?? SIDES.RIGHT;
  const isRight = level.direction !== "DOWN";
  const { node, layer } = isRight ? SPACING.RIGHT : SPACING.DOWN;
  const ports = new Map(level.cards.map((card) => [card.id, []]));
  const edges = [];
  for (const line of level.lines) {
    if (!ports.has(line.from) || !ports.has(line.to)) continue;
    ports.get(line.from).push({ id: `${line.key}>`, width: 1, height: 1, layoutOptions: { "elk.port.side": outSide } });
    ports.get(line.to).push({ id: `>${line.key}`, width: 1, height: 1, layoutOptions: { "elk.port.side": inSide } });
    edges.push({ id: line.key, sources: [`${line.key}>`], targets: [`>${line.key}`] });
  }
  return {
    id: "level",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": isRight ? "RIGHT" : "DOWN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.partitioning.activate": "true",
      ...(isWhole && { "elk.separateConnectedComponents": "false" }),
      "elk.padding": `[${Object.entries(PADDING).map((side) => side.join("=")).join(",")}]`,
      "elk.spacing.nodeNode": String(node),
      "elk.layered.spacing.nodeNodeBetweenLayers": String(layer),
      "elk.spacing.edgeEdge": "7",
      "elk.spacing.edgeNode": "12",
      "elk.layered.spacing.edgeNodeBetweenLayers": "14",
      "elk.spacing.portPort": "9",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    },
    children: level.cards.map((card) => ({
      id: card.id,
      width: card.w,
      height: card.h,
      ports: ports.get(card.id),
      layoutOptions: { "elk.partitioning.partition": String(card.band), "elk.portConstraints": "FIXED_SIDE", "elk.portAlignment.default": "DISTRIBUTED" },
    })),
    edges,
  };
}

function placesOf(laid) {
  const cards = {};
  for (const child of laid.children ?? []) cards[child.id] = [child.x, child.y];
  const lines = {};
  for (const edge of laid.edges ?? []) {
    const section = edge.sections?.[0];
    if (section) lines[edge.id] = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map((point) => [point.x, point.y]);
  }
  return { width: laid.width, height: laid.height, cards, lines };
}

// ELK lays out each group of joined cards by itself and packs the groups, which can put cards of one band beside those of another.
async function placesFor(elk, level) {
  const places = placesOf(await elk.layout(graphOf(level)));
  if (areBandsApart(level, places)) return places;
  const joined = joinedIn(level);
  return withLoose(level, joined.cards.length ? placesOf(await elk.layout(graphOf(joined, true))) : { cards: {}, lines: {} });
}

export async function layOutLevels(levels) {
  const elk = new ELK({ workerUrl: Bun.resolveSync("elkjs/lib/elk-worker.min.js", import.meta.dir) });
  const layouts = {};
  try {
    for (const level of levels) {
      try {
        layouts[level.key] = await placesFor(elk, level);
      } catch (error) {
        layouts[level.key] = { error: `ELK could not lay this level out: ${error.message ?? error}` };
      }
    }
  } finally {
    elk.terminateWorker();
  }
  return layouts;
}

if (import.meta.main) {
  try {
    // Cut up over the arguments, as the system limits how long one may be.
    const { levels } = JSON.parse(process.argv.slice(2).join(""));
    console.log(JSON.stringify({ layouts: await layOutLevels(levels) }));
  } catch (error) {
    console.error(`chartroom: the levels could not be laid out: ${error.message ?? error}`);
    process.exit(1);
  }
}
