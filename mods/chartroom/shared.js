import { focused, layout, panes, props, spaces } from "herdr";

export const BLOCK = "chartroom";
export const MOD = "chartroom";
export const BUTTON = "chartroom-button";
export const ICONS = "mods/workspace-chrome";
export const PINNED = "pinned";
export const PICKED = "picked";
export const ZOOM_STEP = 1.2;
export const FOLDED_SETTING = "detailsFolded";
export const DETAILS_WIDTH_SETTING = "detailsWidth";
export const DETAILS_HEIGHT_SETTING = "detailsHeight";
export const IMPACT_WAY_SETTING = "impactDirection";
export const IMPACT_DIRECT_SETTING = "impactDirectOnly";
export const ASK_MODEL = "askModel";
export function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
export const panel = () => find(layout(), BLOCK);
export const isShown = () => Boolean(panel()) && panel().hidden !== true;
export const isTab = () => Boolean(props()?.tab);
export const isOpen = () => isTab() || isShown();
export const baseName = (folder) => folder.slice(folder.lastIndexOf("/") + 1) || folder;
// Herdr limits how long a script may run and how long a render may wait.
export const pauseOn = (cx) => () => new Promise((resolve) => cx.timer.after(0, () => resolve()));
export function location() {
  const space = spaces().find((one) => one.active);
  const f = focused();
  const pane = f?.pane ? panes().find((one) => one.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, on, space: space?.id ?? null };
}
export function store(key, value) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
}

// A chart is known to be there before it is in, which takes a while for a big one.
export const isHalfRead = ({ kind, chart }) => kind !== "none" && !chart;

export const isFar = ({ place, chartOn }) => Boolean(place?.on || chartOn);

// A chart stays in view while the terminal is on a machine that has not answered.
export function placeInView({ folder, place, chartOn, isLeaving }) {
  const on = chartOn ?? null;
  return folder && isLeaving && on !== (place?.on ?? null) ? { cwd: folder, on, space: null } : place;
}

export function canDrawIn(panel) {
  const place = placeInView(panel);
  return Boolean(place?.cwd) && !place.on;
}
