import { widthOf } from "./letters.js";

export const LABEL_SIZE = 11;
export const LABEL_PAD = 6;
export const RULE_AT = 9;
const HEIGHT = 18;
const GAP = 3;
const FURTHEST = { across: 48, down: 24 };

export const labelWords = (band) => `${band.label}  ${band.count}`;

const nearest = [];
for (let across = 0; across <= FURTHEST.across; across += 2) {
  for (let down = -FURTHEST.down; down <= FURTHEST.down; down += 2) nearest.push([across, down]);
}
nearest.sort(([ax, ay], [bx, by]) => ax + 2 * Math.abs(ay) - bx - 2 * Math.abs(by));

const isOver = (box, { x0, x1, y0, y1 }) => box.x0 < x1 && box.x1 > x0 && box.y0 < y1 && box.y1 > y0;

function stretchesNear(lines, near) {
  const all = [];
  for (const { points } of lines) {
    let [ax, ay] = points[0];
    for (let i = 1; i < points.length; i += 1) {
      const [bx, by] = points[i];
      const isFar = (ax >= near.x1 && bx >= near.x1) || (ay >= near.y1 && by >= near.y1) || (ax <= near.x0 && bx <= near.x0) || (ay <= near.y0 && by <= near.y0);
      if (!isFar) all.push({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) });
      [ax, ay] = [bx, by];
    }
  }
  return all;
}

export function stepAside(band, cards, lines) {
  const width = widthOf(labelWords(band), LABEL_SIZE) + 2 * LABEL_PAD;
  const placeAt = ([across, down]) => ({ x0: band.x + across, x1: band.x + across + width, y0: band.y + down, y1: band.y + down + HEIGHT });
  const home = placeAt([0, 0]);
  const stretches = stretchesNear(lines, { x0: home.x0 - GAP, x1: home.x1 + FURTHEST.across + GAP, y0: home.y0 - FURTHEST.down, y1: home.y1 + FURTHEST.down });
  const isClear = (place) => {
    const words = { x0: place.x0 - GAP, x1: place.x1 + GAP, y0: place.y0 + 1, y1: place.y1 - 1 };
    return !stretches.some((one) => isOver(one, words));
  };
  if (isClear(home)) return [0, 0];
  const boxes = cards.filter((card) => card.y < home.y1 + FURTHEST.down && card.y + card.h > home.y0 - FURTHEST.down)
    .map((card) => ({ x0: card.x, x1: card.x + card.w, y0: card.y, y1: card.y + card.h }));
  const fits = (step) => {
    const place = placeAt(step);
    const rule = { x0: band.x, x1: band.x + band.w, y0: place.y0 + RULE_AT, y1: place.y0 + RULE_AT + 1 };
    return place.y0 >= 0 && (step[0] === 0 || place.x1 <= band.x + band.w) && isClear(place) && !boxes.some((box) => isOver(box, place) || isOver(box, rule));
  };
  return nearest.find(fits) ?? [0, 0];
}
