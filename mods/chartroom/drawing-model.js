import { costOf, costOfCalls, grouped } from "./find.js";

export const STEPS = [
  { step: "scan", label: "Reading the code", short: "Read", share: 0.1 },
  { step: "parts", label: "Finding the app's parts", short: "Find the parts", share: 0.25 },
  { step: "describe", label: "Describing every file", short: "Describe every file", shortUpdate: "Describe what changed", share: 0.55 },
  { step: "build", label: "Drawing the chart", short: "Draw", share: 0.1 },
];
const DESCRIBE = 2;
const PARTS_SECONDS = 60;

export const filesWords = (count, word = "file") => `${grouped(count)} ${word}${count === 1 ? "" : "s"}`;
const partOf = (some, all) => (all ? Math.min(1, some / all) : 0);

export function stepAt(progress) {
  if (progress?.step === "done") return { index: STEPS.length, part: 0 };
  const index = STEPS.findIndex((one) => one.step === progress?.step);
  if (index === DESCRIBE || (index < 0 && progress?.parts)) return { index: DESCRIBE, part: progress.isUpdate ? partOf(progress.done, progress.total) : partOf(progress.kept ?? progress.done, progress.files ?? progress.total) };
  return { index: Math.max(0, index), part: index === 0 ? partOf(progress.done, progress.total) : 0 };
}

export function shareOf(progress) {
  const { index, part } = stepAt(progress);
  return STEPS.slice(0, index).reduce((sum, one) => sum + one.share, 0) + (STEPS[index]?.share ?? 0) * part;
}

export function nowWords(progress) {
  if (progress?.step === "scan") return "Reading what every file defines, imports and answers.";
  if (progress?.step === "parts") return "Claude is finding the parts of your app.";
  if (progress?.step === "describe" && progress.isUpdate && progress.total) return `Claude is describing what changed: ${grouped(progress.done)} of ${filesWords(progress.total)}.`;
  if (progress?.step === "describe" && !progress.isUpdate) return `Claude is describing every file: ${grouped(progress.kept ?? progress.done)} of ${grouped(progress.files ?? progress.total)}.`;
  return progress?.step ? "Putting it all together." : "Starting.";
}

function longWords(seconds) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${Math.max(1, minutes)} min`;
  return `${Math.round(seconds / 1800) / 2} hours`;
}

export function leftWords(progress) {
  if (progress?.step === "build" || progress?.step === "done") return "almost there";
  if (progress?.step === "parts" && progress.files && !progress.isUpdate) return `about ${longWords(PARTS_SECONDS + costOf(progress.files).seconds)} left`;
  if (progress?.step !== "describe") return "";
  const rest = progress.total - progress.done;
  if (rest <= 0) return "almost there";
  const secondsToLastBatch = (Date.parse(progress.updatedAt) - Date.parse(progress.describingSince)) / 1000;
  const seconds = progress.done && secondsToLastBatch > 0 ? (secondsToLastBatch / progress.done) * rest : (progress.calls ? costOfCalls(progress.calls) : costOf(rest)).seconds;
  return seconds < 45 ? "under a minute left" : `about ${longWords(seconds)} left`;
}

function lastedWords(from, to) {
  const seconds = Math.round((to - Date.parse(from ?? "")) / 1000);
  if (!Number.isFinite(seconds)) return "";
  return seconds < 60 ? `${Math.max(0, seconds)} s` : longWords(seconds);
}

export function runningWords(progress, now = Date.now()) {
  const lasted = lastedWords(progress?.startedAt, now);
  return lasted && `running ${lasted}`;
}

export const undescribedAfter = (progress) => (progress?.step === "done" ? progress.undescribed ?? (Math.max(0, progress.files - progress.kept) || 0) : 0);

export const undescribedIn = (chart, progress) => chart?.meta?.counts?.undescribed ?? undescribedAfter(progress);

export const undescribedWords = (count) => (count ? `${filesWords(count)} ${count === 1 ? "has" : "have"} no description yet.` : "");

export const isUnfinished = (progress) => Boolean(progress?.parts) && progress.step !== "done";

function keptWords(progress) {
  if (!progress.kept) return "The parts are named and kept; no file is described yet.";
  if (progress.step === "stopped" || progress.step === "failed") return `${grouped(progress.kept)} of ${grouped(progress.files)} files are described and kept.`;
  return "What Claude described is kept, up to the last time it was saved.";
}

export function endedHead(progress) {
  const lasted = lastedWords(progress.startedAt, Date.parse(progress.updatedAt ?? ""));
  const kept = keptWords(progress);
  const title = progress.limit ? "Your Claude's usage limit was reached"
    : progress.step === "stopped" ? "The drawing was stopped"
      : progress.step === "failed" ? "The drawing failed" : "The drawing ended early";
  return {
    title,
    kept: progress.limit?.resets ? `${kept} Your limit resets ${progress.limit.resets}.` : kept,
    reason: progress.step === "failed" && !progress.limit ? progress.error || "" : "",
    lasted: lasted && `${progress.step === "failed" && !progress.limit ? "failed" : "stopped"} after ${lasted}`,
  };
}

export function bigFigures(files) {
  const { calls, seconds } = costOf(files);
  const minutes = Math.round(seconds / 60);
  const long = minutes >= 90 ? `~${Math.round(seconds / 1800) / 2} h` : `~${minutes >= 20 ? Math.round(minutes / 5) * 5 : minutes} min`;
  return [
    { figure: grouped(files), about: "code files" },
    { figure: grouped(calls), about: "calls to Claude" },
    { figure: long, about: "for the first chart" },
  ];
}

const NARROW = 620;
const NARROWEST = 340;
const WIDEST = 760;
const GHOSTS = 9;
const AROUND = 350;

export function roomFor({ width, height }) {
  const isNarrow = width < NARROW;
  const columns = width < NARROWEST ? 1 : isNarrow ? 2 : 3;
  const [card, gap, pad, side] = isNarrow ? [64, 8, 12, 16] : [74, 10, 16, 24];
  const rows = Math.max(1, Math.floor((height - AROUND + gap) / (card + gap)));
  return { isNarrow, columns, rows, card, gap, pad, side, most: rows * columns, width: Math.max(0, Math.min(WIDEST, Math.floor(width) - 2 * side)) };
}

export const ghostsIn = (room) => Math.min(room.most, Math.floor(GHOSTS / room.columns) * room.columns);

export function heightOf(room, count) {
  const rows = Math.ceil(count / room.columns);
  return rows * room.card + (rows - 1) * room.gap + 2 * room.pad + 2;
}

export const partsIn = (progress) => (progress.isUpdate ? [...progress.parts.filter((part) => part.changed), ...progress.parts.filter((part) => !part.changed)] : progress.parts);

export function fillOf(part, isUpdate) {
  if (isUpdate && !part.changed) return { share: 0, isDone: false, words: "nothing changed" };
  const [all, word] = isUpdate ? [part.changed, "changed file"] : [part.files, "file"];
  const done = part.done - (part.files - all);
  return { share: partOf(done, all), isDone: done >= all, words: done > 0 && done < all ? `${grouped(done)} of ${filesWords(all, word)}` : filesWords(all, word) };
}

export function cardsIn(parts, most) {
  if (parts.length <= most) return parts;
  const rest = parts.slice(most - 1);
  const sum = (key) => rest.reduce((all, part) => all + part[key], 0);
  const label = most === 1 ? `All ${rest.length} parts` : `${rest.length} more parts`;
  return [...parts.slice(0, most - 1), { label, kind: "library", files: sum("files"), changed: sum("changed"), done: sum("done"), isNow: rest.some((part) => part.isNow) }];
}
