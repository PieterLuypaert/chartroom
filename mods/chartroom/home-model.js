import { baseName } from "./model.js";

export const CHOOSE = "choose";
const MOST_KEPT = 30;
const KEPT_FIELDS = ["folder", "on", "name", "summary", "files", "drawnAt"];
const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ROWS_ABOVE = 2;

// macOS hands out the same folder with its accents composed or decomposed.
const pathOf = (folder) => folder.normalize("NFC").replace(/(.)\/$/, "$1");
export const keyOf = ({ folder, on }) => `${on ?? ""}:${pathOf(folder)}`;
export const isIn = (folder, root) => pathOf(folder) === pathOf(root) || pathOf(folder).startsWith(`${pathOf(root)}/`);
const hasItsOwn = (one) => one.hasChart || one.isDrawing || Boolean(one.progress);
export const leadsTo = (root, one) => (hasItsOwn(one) ? pathOf(one.folder) === pathOf(root) : isIn(one.folder, root));
const isSame = (a, b) => KEPT_FIELDS.every((field) => (a[field] ?? null) === (b[field] ?? null));

export function withOpened(kept, one) {
  if (kept[0] && isSame(kept[0], one)) return kept;
  return [one, ...kept.filter((old) => keyOf(old) !== keyOf(one))].slice(0, MOST_KEPT);
}

export function homeSources({ kept, projects, here, homeFolder }) {
  const sources = new Map();
  const add = (source) => {
    const key = keyOf(source);
    if (key === keyOf({ folder: homeFolder, on: null })) return;
    sources.set(key, { ...source, ...sources.get(key), isOpenSpace: Boolean(source.isOpenSpace || sources.get(key)?.isOpenSpace) });
  };
  for (const one of kept) add({ folder: one.folder, on: one.on ?? null, known: one });
  for (const one of projects) add({ folder: one.folder, on: one.on ?? null, label: one.label, isOpenSpace: true });
  const { cwd, on = null } = here ?? {};
  if (cwd && ![...sources.values()].some((one) => one.on === on && isIn(cwd, one.folder))) add({ folder: cwd, on, isOpenSpace: true });
  return [...sources.values()];
}

function entryOf(source, found) {
  const isAnswered = Boolean(found && !found.error);
  const root = found?.root ?? source.folder;
  const about = isAnswered ? found : source.known ?? {};
  const hasChart = isAnswered ? found.hasChart : Boolean(source.known?.drawnAt);
  return {
    id: keyOf({ folder: root, on: source.on }), folder: root, on: source.on, hasChart,
    label: about.name ?? (hasChart ? null : source.label) ?? baseName(root), summary: about.summary ?? "", files: about.files ?? null, drawnAt: about.drawnAt ?? null,
    isDrawing: Boolean(isAnswered && found.isDrawing), progress: found?.progress ?? null, error: found?.error ?? null, isHere: false, isTwin: false,
  };
}

const newestFirst = (a, b) => Number(b.isDrawing) - Number(a.isDrawing) || (b.drawnAt ?? "").localeCompare(a.drawnAt ?? "");

export function homeOf({ sources, found, here }) {
  const entries = new Map();
  let lastId = null;
  let isPending = false;
  let isPendingHere = false;
  for (const source of sources) {
    const answer = found.get(keyOf(source));
    if (!answer && !source.known) {
      isPending = true;
      isPendingHere ||= source.on === null;
      continue;
    }
    if (answer && !answer.error && !answer.root && !source.isOpenSpace) continue;
    const entry = entryOf(source, answer);
    entries.set(entry.id, entry);
    if (source.known) lastId ??= entry.id;
  }
  const all = [...entries.values()];
  const around = here?.cwd ? all.filter((one) => one.on === (here.on ?? null) && isIn(here.cwd, one.folder)).sort((a, b) => b.folder.length - a.folder.length)[0] : null;
  if (around) around.isHere = true;
  const charts = all.filter((one) => one.hasChart || one.isDrawing).sort(newestFirst);
  for (const one of charts) one.isTwin = charts.some((other) => other !== one && other.label === one.label);
  const others = all.filter((one) => !one.hasChart && !one.isDrawing).sort((a, b) => Number(b.isHere) - Number(a.isHere));
  return { charts, others, lastId, hereId: around?.id ?? null, isPending, isPendingHere, items: [...charts.map((one) => one.id), ...others.map((one) => one.id), CHOOSE] };
}

export const atOf = (home, at) => (home.items.includes(at) ? at : home.lastId ?? home.hereId ?? home.items[0]);

export function columnsFor(width) {
  return width >= 700 ? 3 : width >= 480 ? 2 : 1;
}

export function movedAt(home, at, key, columns) {
  const { items } = home;
  const count = home.charts.length;
  const index = items.indexOf(at);
  const lastRow = Math.floor((count - 1) / columns) * columns;
  const to = () => {
    if (key === "left") return index - 1;
    if (key === "right") return index + 1;
    if (key === "up") return index >= count ? (index === count ? lastRow : index - 1) : index - columns;
    if (index >= count) return index + 1;
    return index >= lastRow ? count : Math.min(count - 1, index + columns);
  };
  return items[to()] ?? at;
}

export function rowOf(home, at, columns) {
  const index = home.items.indexOf(at);
  const count = home.charts.length;
  if (index < Math.min(count, columns)) return 0;
  if (index < count) return ROWS_ABOVE + Math.floor(index / columns);
  const above = count ? ROWS_ABOVE + Math.ceil(count / columns) - 1 : 0;
  return above + ROWS_ABOVE + index - count;
}

export function agoWords(iso, now = Date.now()) {
  const at = Date.parse(iso ?? "");
  if (!Number.isFinite(at)) return "";
  const passed = now - at;
  if (passed < MINUTE) return "just now";
  if (passed < HOUR) return `${Math.floor(passed / MINUTE)} min ago`;
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  if (at >= midnight) return `${Math.floor(passed / HOUR)} h ago`;
  const days = Math.ceil((midnight - at) / DAY);
  if (days <= 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  const date = new Date(at);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${date.getFullYear() === new Date(now).getFullYear() ? "" : ` ${date.getFullYear()}`}`;
}

function endOfWhatFits(text, letters, lines) {
  let line = 1;
  let used = 0;
  let end = 0;
  for (const { 0: word, index } of text.matchAll(/\S+/g)) {
    if (used && used + 1 + word.length > letters) {
      line += 1;
      used = 0;
    }
    used += (used ? 1 : 0) + word.length;
    line += Math.ceil(used / letters) - 1;
    used -= (Math.ceil(used / letters) - 1) * letters;
    if (line > lines) return end || letters * lines - 1;
    if (line < lines || used < letters) end = index + word.length;
  }
  return text.length;
}

export function shortened(text, letters, lines) {
  const end = endOfWhatFits(text, letters, lines);
  if (end >= text.length) return text;
  const start = text.slice(0, end);
  const sentence = Math.max(...[". ", "! ", "? "].map((stop) => `${start} `.lastIndexOf(stop)));
  if (sentence > letters * lines * 0.4) return start.slice(0, sentence + 1);
  return `${start.replace(/[\s,;:.–-]+$/, "")}…`;
}
