const NEAREST = 2.5;
const SHARE_OF_VIEW = 0.8;
const EDGE = 60;

export const middleOf = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

export const eased = (share) => (1 - Math.cos(Math.PI * share)) / 2;

export const inSight = (cards, { origin, view, hovered = null }) => cards.filter(({ id, x, y, w, h }) =>
  id === hovered || (x + w + origin.x > -EDGE && y + h + origin.y > -EDGE && x + origin.x < view.width + EDGE && y + origin.y < view.height + EDGE));

export function nearZoom({ card, view, zoom }) {
  const fits = SHARE_OF_VIEW * Math.min(view.width / card.w, view.height / card.h);
  return Math.max(zoom, Math.min(NEAREST, zoom * fits));
}

export function cameraAt({ far, near, middle, view, share }) {
  const ratio = near / far;
  const scale = ratio ** share;
  const left = ratio === 1 ? 1 - share : (ratio - scale) / (ratio - 1);
  const goal = { x: view.width / 2, y: view.height / 2 };
  return { zoom: far * scale, at: { x: goal.x + (middle.x - goal.x) * left, y: goal.y + (middle.y - goal.y) * left } };
}
