import { layout, props } from "herdr";

export const BLOCK = "chartroom";
export const MOD = "chartroom";
export const PINNED = "pinned";
export const PICKED = "picked";
export const FOLDED_SETTING = "detailsFolded";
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
export function store(key, value) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
}
