import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { askClaude, stopAll } from "./claude.js";
import { detailsOf, levelOf, levelWith, revOf } from "../mods/chartroom/level-model.js";
import { readChart } from "../mods/chartroom/model.js";
import { explainKey, stopMark } from "../mods/chartroom/find.js";
import { isModelName } from "../mods/chartroom/models.js";
import { conversationsOf } from "../mods/chartroom/conversations.js";

const ASK_TOOLS = ["Read", "Grep", "Glob"];
const MAX_PARTS = 150;
const MAX_FILES = 80;
const MAX_CARDS = 8;
export const MAX_EARLIER = 3;
export const KEPT_EACH = 8;
export const KEPT = 200;

export const EXPLAIN = "Explain this card to its owner: what it does for the app and the people who use it, how it works in a few steps, what it relies on and what relies on it, and anything to watch out for. At most about 120 words.";
const EXPLAIN_MODEL = process.env.CHARTROOM_DESCRIBE_MODEL || "sonnet";

const text = { type: "string" };
export const ASK_SCHEMA = { type: "object", required: ["answer", "cards"], properties: { answer: text, cards: { type: "array", items: text } } };

export async function chartIn(folder) {
  const found = await readFile(join(folder, ".chartroom", "chart.json"), "utf8").catch(() => null);
  if (found === null) throw new Error("this project has no chart to ask about yet");
  return readChart(found);
}

const cardLine = (ref, label, about) => `CARD ${ref}  ${label}${about ? ` — ${about}` : ""}`;

export function askPrompt(chart, { question, card, focus, explain = false, earlier = [] }) {
  const parts = [...chart.nodes.values()].slice(0, MAX_PARTS).map((node) => cardLine(`n:${node.id}`, node.label, `${node.kind}${node.parent ? `, in n:${node.parent}` : ""}. ${node.summary ?? ""}`.trim()));
  return [
    `You are answering a question about the code in this folder, for the person who owns the app, who may not read code. Answer in plain everyday words, in at most about 150 words: short paragraphs or a short list, in Markdown. Read the code with your tools where the chart below is not enough, and name a file by its path when it helps.`,
    `In "cards", list the ids (exactly as written after CARD below) of the parts and files your answer is about, at most ${MAX_CARDS}, the most important first.`,
    "",
    `The app: ${chart.name}. ${chart.summary}`,
    "",
    "Its parts:",
    ...parts,
    ...subjectLines(chart, { card, focus, explain }),
    ...earlierLines(earlier),
    "",
    `Question: ${question}`,
  ].join("\n");
}

function earlierLines(earlier) {
  if (!earlier.length) return [];
  return [
    "",
    `The question goes on from this conversation, the oldest first. Words such as "it" and "that" can point back to it. Do not repeat what was said already, and read the code again where an earlier answer may be wrong or too short.`,
    ...earlier.flatMap((one) => ["", `Earlier question: ${one.question}`, `Earlier answer: ${one.answer}`]),
  ];
}

function subjectLines(chart, { card, focus, explain }) {
  if (card) return ["", ...aboutLines(chart, card, "The question is about this card"), ...(explain ? [] : askedInside(chart, card, focus))];
  const part = chart.nodes.get(focus);
  if (!part) return [];
  const inside = [...chart.nodes.values()].filter((node) => node.parent === part.id);
  return [
    "",
    ...aboutLines(chart, `n:${part.id}`, "The question is asked inside this part, and is about it"),
    ...(inside.length ? [`The parts in it: ${inside.map((node) => `${node.label} (n:${node.id})`).join(", ")}`] : []),
  ];
}

// A level only draws what goes in or out of its part, so a card beside that part is described from its own level.
function askedInside(chart, card, focus) {
  const part = chart.nodes.get(focus);
  return part && part.id !== levelWith(chart, card) ? [`It is asked while looking inside this part: ${cardLine(`n:${part.id}`, part.label, part.summary)}`] : [];
}

function aboutLines(chart, card, words) {
  const details = detailsOf(levelOf(chart, levelWith(chart, card)), card);
  const lines = [`${words}: ${details ? cardLine(card, details.card.label, details.card.summary) : card}`];
  if (card.startsWith("n:")) {
    const files = [...chart.files.values()].filter((file) => file.n === card.slice(2)).slice(0, MAX_FILES);
    if (files.length) lines.push("Its own files:", ...files.map((file) => cardLine(`f:${file.p}`, file.name || file.p, file.d)));
  } else {
    const routes = chart.routes.filter((route) => route.f === card.slice(2));
    if (routes.length) lines.push("Its endpoints:", ...routes.map((route) => `  ${route.m} ${route.p} — ${route.name ?? ""}`));
  }
  for (const [title, ends] of [["It uses", details?.uses ?? []], ["It is used by", details?.usedBy ?? []]]) {
    if (ends.length) lines.push(`${title}:`, ...ends.map(({ card: other, line }) => `  ${other.label} (${other.id})${line.labels.length ? `: ${line.labels.slice(0, 6).join(", ")}` : ""}`));
  }
  return lines;
}

export function checkAnswer(chart, answer) {
  const isKnown = (ref) => (ref.startsWith("n:") && chart.nodes.has(ref.slice(2))) || (ref.startsWith("f:") && chart.files.has(ref.slice(2)));
  return { answer: answer.answer.trim(), cards: [...new Set(answer.cards.map((ref) => ref.trim()).filter(isKnown))].slice(0, MAX_CARDS) };
}

async function writeWhole(path, value) {
  await writeFile(`${path}.tmp`, JSON.stringify(value));
  await rename(`${path}.tmp`, path);
}

async function keptAt(dir, id) {
  return { ...JSON.parse(await readFile(join(dir, `${id}.json`), "utf8")), id };
}

async function askedAt(dir, id) {
  try {
    return await keptAt(dir, id);
  } catch (error) {
    console.error(`chartroom: ${join(dir, `${id}.json`)} is kept, as it could not be read: ${error.message}`);
    return { id, isUnread: true };
  }
}

function subjectOf({ id, card = null, focus = null, isUnread }) {
  if (isUnread) return `unread ${id}`;
  return card ? `card ${card}` : `level ${focus ?? ""}`;
}

async function earlierIn(dir, follows) {
  const earlier = [];
  for (let id = follows; id && earlier.length < MAX_EARLIER;) {
    if (!/^\d+$/.test(id)) throw new Error(`${JSON.stringify(id)} is no answer to reply to`);
    const one = await keptAt(dir, id).catch(() => null);
    if (one?.status !== "done") break;
    earlier.unshift(one);
    id = one.follows;
  }
  if (follows && !earlier.length) throw new Error("the answer it replies to is gone");
  return earlier;
}

async function prune(dir) {
  const ids = (await readdir(dir)).filter((name) => /^\d+\.json$/.test(name)).map((name) => name.slice(0, -".json".length)).sort((a, b) => Number(b) - Number(a));
  const counts = new Map();
  let seen = 0;
  for (const { asks } of conversationsOf(await Promise.all(ids.map((id) => askedAt(dir, id))))) {
    const subject = subjectOf(asks[0]);
    counts.set(subject, (counts.get(subject) ?? 0) + 1);
    const isTooMany = seen > 0 && seen + asks.length > KEPT;
    seen += asks.length;
    if (isTooMany || counts.get(subject) > KEPT_EACH) await Promise.all(asks.map((one) => rm(join(dir, `${one.id}.json`), { force: true })));
  }
}

async function main() {
  const [folder, id, payload] = process.argv.slice(2);
  if (!folder || !/^[0-9a-f]+$/.test(id ?? "") || !payload) throw new Error("usage: bun draw/ask.js <folder> <id> '<question as JSON>'");
  const { question: asked, card = null, focus = null, explain = false, model: chosen = null, follows = null, since = null } = JSON.parse(payload);
  if (explain && (!card || id !== explainKey(card))) throw new Error("an explanation is kept under its card's key");
  const question = explain ? EXPLAIN : asked;
  // null: Claude Code's default model.
  const model = explain ? EXPLAIN_MODEL : chosen;
  const dir = join(folder, ".chartroom", explain ? "explains" : "asks");
  const path = join(dir, `${id}.json`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(folder, ".chartroom", ".gitignore"), "*\n");
  const record = { id, question, card, focus, explain, model, ...(follows && { follows }), status: "asking", pid: process.pid, startedAt: new Date().toISOString() };
  const mark = join(folder, ".chartroom", "asks", `${stopMark(id, Number(since))}.stop`);
  let isStopped = false;
  const end = async (more) => {
    // A claude that is stopped fails the question too, and that is not how it ended.
    if (isStopped && more.status !== "stopped") return;
    await writeWhole(path, { ...record, ...more, endedAt: new Date().toISOString() });
    await rm(mark, { force: true });
  };
  // The record of an explanation can be that of one asked for later by now.
  if (existsSync(mark) && explain) return rm(mark, { force: true });
  process.on("SIGTERM", async () => {
    isStopped = true;
    stopAll();
    await end({ status: "stopped" });
    process.exit(1);
  });
  await writeWhole(path, record);
  if (existsSync(mark)) return end({ status: "stopped" });
  try {
    if (!explain && !isModelName(chosen)) throw new Error(`${JSON.stringify(chosen)} is not a model the Chartroom asks on`);
    const chart = await chartIn(folder);
    const earlier = await earlierIn(dir, follows);
    const answer = await askClaude({ cwd: folder, prompt: askPrompt(chart, { question, card, focus, explain, earlier }), schema: ASK_SCHEMA, tools: ASK_TOOLS, model });
    await end({ status: "done", chart: chart.meta.generatedAt ?? null, rev: revOf(chart, card), ...checkAnswer(chart, answer) });
  } catch (error) {
    console.error(error);
    await end({ status: "failed", error: error.message });
    process.exitCode = 1;
  } finally {
    if (!explain) await prune(dir);
  }
}

if (import.meta.main) await main();
