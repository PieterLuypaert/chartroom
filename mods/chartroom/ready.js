import { explainKey } from "./find.js";
import { keyOf } from "./home-model.js";
import { undescribedAfter, undescribedWords } from "./drawing-model.js";

export const START_MS = 20 * 1000;
const LONGEST_ANSWER_MS = 31 * 60 * 1000;
const LONGEST_QUESTION = 80;
const MOST_TARGETS = 20;
export const NOT_BEGUN = "It ended before it began.";
const NOT_DONE = "It ended before it was done.";

export function settled(record, now = Date.now()) {
  const isLost = record?.status === "asking" && !record.isRunning && now - Date.parse(record.startedAt) > LONGEST_ANSWER_MS;
  return isLost ? { ...record, status: "failed", error: "it stopped before it was done" } : record;
}

export const waitingKey = ({ kind, folder, card, id }) => [kind, keyOf({ folder, on: null }), { explain: card, ask: id }[kind] ?? ""].join("\n");
const isSame = (a, b) => waitingKey(a) === waitingKey(b) && a.since === b.since;

export const withWaiting = (all, one) => [...all.filter((other) => waitingKey(other) !== waitingKey(one)), one];
export const withoutWaiting = (all, one) => all.filter((other) => !isSame(other, one));
export const isWaiting = (all, one) => all.some((other) => isSame(other, one));

export const recordOf = ({ kind, card, id }) => ({ chart: "progress.json", explain: `explains/${explainKey(card ?? "")}.json`, ask: `asks/${id}.json` })[kind];

function outcomeOfChart({ record, log, name }) {
  const undescribed = undescribedAfter(record);
  if (record.step === "done") return { end: "done", name, isUpdate: record.isUpdate === true, ...(undescribed && { undescribed }) };
  if (record.step === "stopped") return { end: "stopped" };
  return { end: "failed", name, why: record.error || log || NOT_DONE };
}

function outcomeOfAnswer(record, now) {
  const { status, error } = settled(record, now);
  if (status === "asking") return null;
  return status === "failed" ? { end: "failed", why: error || NOT_DONE } : { end: status };
}

export const hasBegun = (since, record) => Date.parse(record?.startedAt) >= since;

export function outcomeOf(one, found, now = Date.now()) {
  if (found.state === "gone") return { end: "stopped" };
  if (found.state === "running") return null;
  if (!hasBegun(one.since, found.record)) return now - one.since < START_MS ? null : { end: "failed", why: found.log || NOT_BEGUN };
  return one.kind === "chart" ? outcomeOfChart(found) : outcomeOfAnswer(found.record, now);
}

const oneLine = (words) => words.replace(/\s+/g, " ").trim();

function asSentence(words) {
  const line = oneLine(words);
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function shortQuestion(question) {
  const letters = Array.from(oneLine(question));
  return letters.length > LONGEST_QUESTION ? `${letters.slice(0, LONGEST_QUESTION - 1).join("").trimEnd()}…` : letters.join("");
}

function titleOf({ kind, name, question }, outcome, chart) {
  const isDone = outcome.end === "done";
  if (kind === "explain") return isDone ? `Your Claude explained ${name}` : `Your Claude could not explain ${name}`;
  if (kind === "ask") return `Your Claude ${isDone ? "answered" : "could not answer"} "${shortQuestion(question)}"`;
  if (!isDone) return `The chart of ${chart} is not finished`;
  return `The chart of ${chart} is ${outcome.isUpdate ? "up to date" : "ready"}`;
}

function bodyOf(one, { undescribed = 0 }, chart) {
  if (one.kind !== "chart") return `On the chart of ${chart}. Click to read it.`;
  return undescribed ? `${undescribedWords(undescribed)} Update asks for ${undescribed === 1 ? "it" : "them"}. Click to open the chart.` : "Click to open it.";
}

export function messageFor(one, outcome) {
  const chart = outcome.name ?? one.label;
  const title = titleOf(one, outcome, chart);
  if (outcome.end !== "done") return { title, body: asSentence(outcome.why), level: "warning" };
  return { title, body: bodyOf(one, outcome, chart), level: "success" };
}

export function withTarget(all, { kind, folder, label, card = null, focus = null, id = null, isTab, space }) {
  const target = { number: (all.at(-1)?.number ?? 0) + 1, kind, folder, label, card, focus, ask: id, isTab, space };
  return [...all, target].slice(-MOST_TARGETS);
}
