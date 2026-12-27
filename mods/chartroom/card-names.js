import { widthOf } from "./letters.js";

export const NAME = { inside: { size: 13, line: 16 }, slim: { size: 12.5, line: 15 } };

const THICKEST_FRAME = 2 * 2;
const BESIDE = { inside: 14 + 20 + 8 + 11 + THICKEST_FRAME, slim: 13 + 15 + 7 + 11 + THICKEST_FRAME };
const ARROW = { inside: 8 + 12, slim: 7 + 11 };

const kept = new WeakMap();

function linesOf(label, room, size) {
  const [first, ...rest] = label.split(/\s+/).filter(Boolean);
  if (!rest.length || widthOf(label, size) <= room) return [label];
  let top = first;
  while (rest.length > 1 && widthOf(`${top} ${rest[0]}`, size) <= room) top += ` ${rest.shift()}`;
  return [top, rest.join(" ")];
}

export function nameOn(card, width, isSlim) {
  const widths = kept.get(card) ?? new Map();
  const known = widths.get(width);
  if (known?.label === card.label) return known;
  const kind = isSlim ? "slim" : "inside";
  const { size } = NAME[kind];
  const room = width - BESIDE[kind] - (card.isOpenable ? ARROW[kind] : 0);
  const lines = linesOf(card.label, room, size);
  const name = { label: card.label, lines, isCut: lines.some((line) => widthOf(line, size) > room) };
  kept.set(card, widths.set(width, name));
  return name;
}
