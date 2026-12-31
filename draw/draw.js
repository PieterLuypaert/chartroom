import { existsSync } from "node:fs";
import { mkdir, readFile, realpath, rename, rm, utimes, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { askClaude, stopAll } from "./claude.js";
import { assign, checkParts, PARTS_SCHEMA, partsPrompt, topPartsOf } from "./parts.js";
import { batchesOf, describeAll, routeKey } from "./describe.js";
import { buildChart, chartText, nameFromPath } from "./build.js";
import { changesSince, drawnBefore, hashesOf } from "./changes.js";
import { countFiles, scan } from "./scan.js";

const UNASSIGNED_SHARE = 0.15;
const PARTS_TOOLS = ["Read", "Grep", "Glob"];
const SAVE_EVERY = 10;

const folder = process.argv[2];
const isUpdate = process.argv.includes("--update");
const isFresh = process.argv.includes("--fresh");
const isCount = process.argv.includes("--count");
const out = join(folder ?? ".", ".chartroom");
const progress = { pid: process.pid, step: "scan", isUpdate, isFresh, startedAt: new Date().toISOString(), done: 0, total: 0, note: "", error: null };

async function writeWhole(path, text, date = null) {
  await writeFile(`${path}.tmp`, text);
  if (date) await utimes(`${path}.tmp`, date, date);
  await rename(`${path}.tmp`, path);
}

let writing = Promise.resolve();
function report(patch) {
  Object.assign(progress, patch, { updatedAt: new Date().toISOString() });
  const text = JSON.stringify(progress);
  writing = writing.catch(() => {}).then(() => writeWhole(join(out, "progress.json"), text));
  return writing;
}

let saving = Promise.resolve();
function saveState(state) {
  const text = JSON.stringify({ version: 1, ...state });
  saving = saving.catch(() => {}).then(() => writeWhole(join(out, "state.json"), text));
  return saving;
}

let working = null;
let drawn = null;
async function keepWork() {
  if (!working) return;
  const { parts, before } = working;
  await saveState({ isPartial: true, parts, ...withEarlier(before, working), drawn });
}

// What Claude was asked about again and did not answer keeps what it was called.
function withEarlier(before, { files, endpoints }) {
  const named = Object.fromEntries(Object.entries(files).filter(([path, file]) => file.name || !before?.files?.[path]));
  return { files: { ...before?.files, ...named }, endpoints: { ...before?.endpoints, ...endpoints } };
}

const keepLast = () => keepWork().catch((error) => console.error("chartroom: the descriptions so far could not be kept:", error));

function goesOnWords() {
  if (!working) return "";
  return ` ${existsSync(join(out, "chart.json")) ? "Update" : "The next drawing"} goes on where this stopped.`;
}

async function readJson(name) {
  const text = await readFile(join(out, name), "utf8").catch(() => null);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    console.log(`chartroom: ${name} is not JSON, so the chart is drawn without it: ${error.message}`);
    return null;
  }
}

async function partsFor(scanned, earlier) {
  if (earlier?.parts) {
    const owner = assign(scanned.files, earlier.parts.parts);
    const unassigned = scanned.files.filter((file) => !owner.get(file.path)).length;
    if (unassigned <= UNASSIGNED_SHARE * scanned.files.length) return { parts: earlier.parts, owner };
  }
  await report({ step: "parts", done: 0, total: 0, files: scanned.files.length, note: `${scanned.files.length} files in ${scanned.repos.length} repo${scanned.repos.length === 1 ? "" : "s"}` });
  const answer = await askClaude({ cwd: scanned.root, prompt: partsPrompt(scanned, earlier?.parts), schema: PARTS_SCHEMA, tools: PARTS_TOOLS });
  const parts = checkParts(answer);
  return { parts, owner: assign(scanned.files, parts.parts) };
}

function shownParts(files, parts, owner, isFresh) {
  const topOf = topPartsOf(parts);
  const shown = new Map(parts.filter((part) => part.parent === null).map((part) => [part.id, { label: part.label, kind: part.kind, files: 0, changed: 0, done: 0, isNow: false }]));
  const shownFor = (id) => {
    const top = topOf(id);
    if (!shown.has(top.id)) shown.set(top.id, { label: top.label, kind: top.kind, files: 0, changed: 0, done: 0, isNow: false });
    return shown.get(top.id);
  };
  for (const file of files) {
    const part = shownFor(owner.get(file.path));
    part.files += 1;
    if (isFresh(file)) part.changed += 1;
    else part.done += 1;
  }
  return { list: [...shown.values()].filter((part) => part.files), shownFor };
}

async function describedFor(scanned, parts, owner, earlier, before) {
  const files = { ...earlier?.files };
  const endpoints = { ...earlier?.endpoints };
  working = { parts, files, endpoints, before };
  await keepWork();
  const isDescribed = ({ path, hash }, known = files) => known[path]?.hash === hash && Boolean(known[path].name);
  const unnamed = new Set(scanned.routes.filter((route) => !endpoints[routeKey(route)]?.name).map((route) => route.file));
  const fresh = scanned.files.filter((file) => !isDescribed(file) || unnamed.has(file.path));
  const waiting = new Set(fresh.map((file) => file.path));
  const gone = new Set();
  const hashOf = new Map(fresh.map((file) => [file.path, file.hash]));
  const shown = shownParts(scanned.files, parts.parts, owner, (file) => hashOf.has(file.path));
  let kept = scanned.files.length - fresh.length;
  const batches = batchesOf(fresh, owner);
  let answered = 0;
  await report({ step: "describe", done: 0, total: fresh.length, calls: batches.length, note: "", files: scanned.files.length, kept, parts: shown.list, describingSince: new Date().toISOString() });
  const partsById = new Map(parts.parts.map((part) => [part.id, part]));
  const onTurn = (done, ids) => {
    const now = new Set(ids.map(shown.shownFor));
    for (const part of shown.list) part.isNow = now.has(part);
    return report({ done, kept });
  };
  const onBatch = async (answer) => {
    for (const file of answer.files) {
      if (!hashOf.has(file.path)) continue;
      if (file.name && waiting.delete(file.path)) {
        kept += 1;
        shown.shownFor(owner.get(file.path)).done += 1;
      }
      if (!isDescribed({ path: file.path, hash: hashOf.get(file.path) })) files[file.path] = { hash: hashOf.get(file.path), name: file.name, d: file.description };
    }
    for (const endpoint of answer.endpoints) endpoints[endpoint.key] = { name: endpoint.name, d: endpoint.description };
    answered += 1;
    if (answered % SAVE_EVERY === 0) await keepWork();
  };
  const onGone = (file, error) => {
    console.log(`chartroom: ${file.path} was left out, as it could not be read any more: ${error.message}`);
    gone.add(file.path);
  };
  const errors = await describeAll({ root: scanned.root, project: parts.project, parts: partsById, batches, scan: scanned, onBatch, onTurn, onGone });
  if (fresh.length && errors.length && kept === scanned.files.length - fresh.length) throw new Error(errors[0]);
  const left = scanned.files.filter((file) => !gone.has(file.path));
  const paths = new Set(left.map((file) => file.path));
  const keys = new Set(scanned.routes.map(routeKey));
  const all = withEarlier(before, { files, endpoints });
  return {
    files: Object.fromEntries(Object.entries(all.files).filter(([path]) => paths.has(path))),
    endpoints: Object.fromEntries(Object.entries(all.endpoints).filter(([key]) => keys.has(key))),
    gone,
    undescribed: left.filter((file) => !isDescribed(file, all.files)).length,
    note: errors.length ? `${errors.length} batch${errors.length === 1 ? "" : "es"} could not be described; an update asks again` : "",
  };
}

function withoutGone(scanned, gone) {
  if (!gone.size) return scanned;
  return {
    ...scanned,
    files: scanned.files.filter((file) => !gone.has(file.path)),
    routes: scanned.routes.filter((route) => !gone.has(route.file)),
    links: scanned.links.filter((link) => !gone.has(link.a) && !gone.has(link.b)),
  };
}

async function draw() {
  const found = await scan(folder, { onFile: (done, total) => (done % 250 === 0 || done === total) && report({ done, total }) });
  if (!found.files.length) throw new Error("there is no code here to chart");
  const state = await readJson("state.json");
  drawn = drawnBefore(state);
  const earlier = isUpdate || (state?.isPartial && !isFresh) ? state : null;
  const { parts, owner } = await partsFor(found, earlier);
  const described = await describedFor(found, parts, owner, earlier, earlier ? null : state);
  const scanned = withoutGone(found, described.gone);
  if (!scanned.files.length) throw new Error("there is no code left here to chart");
  await report({ step: "build", note: described.note, undescribed: described.undescribed });
  const changes = changesSince(drawn, scanned.files, {
    nameOf: (path) => state.files?.[path]?.name || nameFromPath(path),
    ownersOf: (paths) => assign(paths.map((path) => ({ path })), parts.parts),
  });
  const chart = buildChart({ scan: scanned, parts, owner, described, changes });
  working = null;
  const finished = { parts, files: described.files, endpoints: described.endpoints };
  await saveState({ ...finished, drawn });
  await writeWhole(join(out, "uncommitted"), found.uncommitted, found.readAt);
  await writeWhole(join(out, "chart.json"), chartText(chart));
  await saveState({ ...finished, drawn: hashesOf(scanned.files) });
  await report({ step: "done", done: progress.total });
}

async function stop() {
  stopAll();
  progress.step = "stopped";
  await keepLast();
  await report({ step: "stopped" });
  await letGo();
  process.exit(1);
}

function isDrawing(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  const run = Bun.spawnSync(["ps", "-p", String(pid), "-o", "command="]);
  return run.exitCode === 0 && run.stdout.toString().includes("draw/draw.js");
}

async function takeLock() {
  const path = join(out, "pid");
  for (let tries = 0; tries < 2; tries += 1) {
    try {
      await writeFile(path, String(process.pid), { flag: "wx" });
      return true;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const holder = Number(await readFile(path, "utf8").catch(() => ""));
      if (isDrawing(holder)) return false;
      await rm(path, { force: true });
    }
  }
  return false;
}

async function letGo() {
  const holder = Number(await readFile(join(out, "pid"), "utf8").catch(() => ""));
  if (holder === process.pid) await rm(join(out, "pid"), { force: true });
}

async function main() {
  if (!folder) throw new Error("usage: bun draw/draw.js <folder> [--update | --fresh | --count]");
  if ((await realpath(folder)) === (await realpath(homedir()))) throw new Error("the home folder is not a project: pick one");
  if (isCount) return console.log(await countFiles(folder));
  await mkdir(out, { recursive: true });
  await writeFile(join(out, ".gitignore"), "*\n");
  if (!(await takeLock())) {
    console.error("chartroom: a drawing of this folder runs already, so this one leaves it be");
    process.exit(1);
  }
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  try {
    await report({});
    await draw();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    await keepLast();
    if (progress.step === "stopped") await report({ error: error.message });
    else if (error.limit) await report({ step: "failed", error: `${error.message}${goesOnWords()}`, limit: { resets: error.limit.resets } });
    else await report({ step: "failed", error: error.message });
  } finally {
    await letGo();
  }
}

await main();
