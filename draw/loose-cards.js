export const PADDING = { top: 34, left: 16, bottom: 20, right: 16 };
export const SPACING = { RIGHT: { node: 20, layer: 64 }, DOWN: { node: 14, layer: 44 } };
const SHAPE = 1.6;
const PORT = 1;

const turnedFor = (direction) => (direction === "DOWN" ? ([x, y]) => [y, x] : (pair) => [...pair]);
const byBand = (cards) => [...Map.groupBy(cards, (card) => card.band)].sort(([a], [b]) => a - b);

// The first of each pair of numbers below goes across the bands and the second along them, whichever way the level is laid out.
function boardOf({ cards: all, direction }, places) {
  const turned = turnedFor(direction);
  const sizes = new Map(all.map((card) => [card.id, turned([card.w, card.h])]));
  const cards = new Map(Object.entries(places.cards).map(([id, at]) => [id, turned(at)]));
  const lines = new Map(Object.entries(places.lines).map(([key, points]) => [key, points.map(turned)]));
  const start = turned([PADDING.left, PADDING.top]);
  const ends = (axis, inBand) => inBand.filter(({ id }) => cards.has(id)).map(({ id }) => cards.get(id)[axis] + sizes.get(id)[axis]);
  return {
    sizes, cards, start,
    startOf: (inBand) => Math.min(...inBand.filter(({ id }) => cards.has(id)).map(({ id }) => cards.get(id)[0])),
    endOf: (inBand) => Math.max(...ends(0, inBand)),
    reach: (axis) => Math.max(start[axis], ...ends(axis, all), ...[...lines.values()].flat().map((point) => point[axis])),
    // A line starts at a port, just past the side of its card.
    makeRoom(from, by) {
      if (by > 0) for (const at of [...cards.values(), ...[...lines.values()].flat()]) if (at[0] > from + PORT) at[0] += by;
    },
    places() {
      const [width, height] = turned([this.reach(0), this.reach(1)]);
      const back = (map, change) => Object.fromEntries([...map].map(([id, one]) => [id, change(one)]));
      return { width: width + PADDING.right, height: height + PADDING.bottom, cards: back(cards, turned), lines: back(lines, (points) => points.map(turned)) };
    },
  };
}

export function areBandsApart(level, places) {
  const { startOf, endOf } = boardOf(level, places);
  const bands = byBand(level.cards);
  return bands.every(([, inBand], index) => index === 0 || startOf(inBand) >= endOf(bands[index - 1][1]));
}

export function joinedIn(level) {
  const known = new Set(level.cards.map((card) => card.id));
  const joined = new Set(level.lines.filter((line) => known.has(line.from) && known.has(line.to)).flatMap((line) => [line.from, line.to]));
  return { ...level, cards: level.cards.filter((card) => joined.has(card.id)) };
}

function gridOf(loose, { sizes }, { node }, isDown) {
  const [across, along] = [0, 1].map((axis) => Math.max(...loose.map(({ id }) => sizes.get(id)[axis])) + node);
  const [wide, high] = isDown ? [along, across] : [across, along];
  const columns = Math.min(loose.length, Math.max(1, Math.round(Math.sqrt((loose.length * high * SHAPE) / wide))));
  return { across, along, columns, rows: Math.ceil(loose.length / columns) };
}

function putIn(board, loose, { across, along }, [from, at], lanes, isDown) {
  const inLane = Math.ceil(loose.length / lanes);
  loose.forEach(({ id }, index) => {
    const [lane, place] = isDown ? [Math.floor(index / inLane), index % inLane] : [index % lanes, Math.floor(index / lanes)];
    board.cards.set(id, [from + lane * across, at + place * along]);
  });
}

// In a narrow panel the first band goes on above what ELK laid out and the last one below it, so the level gets no wider.
function putOutside({ board, spacing, length }, { loose, hasJoined, isFirst }, grid) {
  const apart = hasJoined ? spacing.node : spacing.layer;
  const rows = Math.ceil(loose.length / Math.max(grid.columns, Math.floor((length + spacing.node) / grid.along)));
  const from = isFirst ? board.start[0] : board.reach(0) + apart;
  if (isFirst) board.makeRoom(-Infinity, rows * grid.across - spacing.node + apart);
  putIn(board, loose, grid, [from, board.start[1]], rows, true);
}

function putPast({ board, spacing, length, isDown }, { inBand, loose, hasJoined, before }, grid) {
  const [from, end] = hasJoined ? [board.startOf(inBand), board.endOf(inBand)] : [before + spacing.layer, before];
  const lanes = Math.min(loose.length, Math.max(isDown ? grid.rows : grid.columns, Math.floor((end - from + spacing.node) / grid.across)));
  board.makeRoom(end, from + lanes * grid.across - spacing.node - end);
  putIn(board, loose, grid, [from, board.start[1] + (length ? length + spacing.node : 0)], lanes, isDown);
}

// Puts the cards without a line in a grid within their own band, where no line comes. A band too small for it gets wider.
export function withLoose(level, places) {
  const isDown = level.direction === "DOWN";
  const spacing = SPACING[isDown ? "DOWN" : "RIGHT"];
  const board = boardOf(level, places);
  const laid = { board, spacing, isDown, length: board.reach(1) - board.start[1] };
  const bands = byBand(level.cards);
  bands.forEach(([, inBand], index) => {
    const loose = inBand.filter(({ id }) => !board.cards.has(id));
    if (!loose.length) return;
    const before = index ? board.endOf(bands[index - 1][1]) : board.start[0] - spacing.layer;
    const put = isDown && (index === 0 || index === bands.length - 1) ? putOutside : putPast;
    put(laid, { inBand, loose, before, hasJoined: loose.length < inBand.length, isFirst: index === 0 }, gridOf(loose, board, spacing, isDown));
  });
  return board.places();
}
