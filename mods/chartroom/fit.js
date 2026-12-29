export const MIN_ZOOM = 0.6;
const LEAST_ZOOM = 0.25;

export function wholeFit(size, view) {
  const zoom = Math.max(LEAST_ZOOM, Math.min(1, view.width / size.width, view.height / size.height));
  return { zoom, pan: { x: 0, y: Math.min(0, (size.height * zoom - view.height) / 2) } };
}

const MARGIN = 48;

export function panToShow(pan, start, size, room) {
  if (start >= pan && start + size <= pan + room) return pan;
  if (start < pan || size > room - 2 * MARGIN) return Math.max(0, start - MARGIN);
  return start + size + MARGIN - room;
}

export const leastZoom = (size, view) => (size ? Math.min(MIN_ZOOM, wholeFit(size, view).zoom) : MIN_ZOOM);
