import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { askClaude, stopAll } from "./claude.js";
import { assign, checkParts, PARTS_SCHEMA, partsPrompt } from "./parts.js";
import { batchesOf, describeAll, routeKey } from "./describe.js";
import { buildChart, chartText } from "./build.js";
import { scan } from "./scan.js";

const UNASSIGNED_SHARE = 0.15;
const PARTS_TOOLS = ["Read", "Grep", "Glob"];

const folder = process.argv[2];
const isUpdate = process.argv.includes("--update");
const out = join(folder ?? ".", ".chartroom");
const progress = { pid: process.pid, step: "scan", isUpdate, startedAt: new Date().toISOString(), done: 0, total: 0, note: "", error: null };

async function writeWhole(path, text) {
  await writeFile(`${path}.tmp`, text);
  await rename(`${path}.tmp`, path);
}

let writing = Promise.resolve();
function report(patch) {
  Object.assign(progress, patch, { updatedAt: new Date().toISOString() });
  const text = JSON.stringify(progress);
  writing = writing.catch(() => {}).then(() => writeWhole(join(out, "progress.json"), text));
  return writing;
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
  await report({ step: "parts", done: 0, total: 0, note: `${scanned.files.length} files in ${scanned.repos.length} repo${scanned.repos.length === 1 ? "" : "s"}` });
  const answer = await askClaude({ cwd: scanned.root, prompt: partsPrompt(scanned, earlier?.parts), schema: PARTS_SCHEMA, tools: PARTS_TOOLS });
  const parts = checkParts(answer);
  return { parts, owner: assign(scanned.files, parts.parts) };
}

async function describedFor(scanned, parts, owner, earlier) {
  const files = { ...earlier?.files };
  const endpoints = { ...earlier?.endpoints };
  const fresh = scanned.files.filter((file) => files[file.path]?.hash !== file.hash || !files[file.path]?.name);
  const hashOf = new Map(fresh.map((file) => [file.path, file.hash]));
  await report({ step: "describe", done: 0, total: fresh.length, note: "" });
  const partsById = new Map(parts.parts.map((part) => [part.id, part]));
  const answer = await describeAll({ root: scanned.root, project: parts.project, parts: partsById, batches: batchesOf(fresh, owner), scan: scanned, onDone: (done) => report({ done }) });
  if (fresh.length && answer.errors.length && !answer.files.length) throw new Error(answer.errors[0]);
  for (const file of answer.files) if (hashOf.has(file.path)) files[file.path] = { hash: hashOf.get(file.path), name: file.name, d: file.description };
  for (const endpoint of answer.endpoints) endpoints[endpoint.key] = { name: endpoint.name, d: endpoint.description };
  const kept = new Set(scanned.files.map((file) => file.path));
  const keys = new Set(scanned.routes.map(routeKey));
  return {
    files: Object.fromEntries(Object.entries(files).filter(([path]) => kept.has(path))),
    endpoints: Object.fromEntries(Object.entries(endpoints).filter(([key]) => keys.has(key))),
    note: answer.errors.length ? `${answer.errors.length} batch${answer.errors.length === 1 ? "" : "es"} could not be described; an update asks again` : "",
  };
}

async function draw() {
  const scanned = await scan(folder, { onFile: (done, total) => (done % 250 === 0 || done === total) && report({ done, total }) });
  if (!scanned.files.length) throw new Error("there is no code here to chart");
  const earlier = isUpdate ? await readJson("state.json") : null;
  const { parts, owner } = await partsFor(scanned, earlier);
  const described = await describedFor(scanned, parts, owner, earlier);
  await report({ step: "build", note: described.note });
  const chart = buildChart({ scan: scanned, parts, owner, described });
  await writeWhole(join(out, "state.json"), JSON.stringify({ version: 1, parts, files: described.files, endpoints: described.endpoints }));
  await writeWhole(join(out, "chart.json"), chartText(chart));
  await report({ step: "done", done: progress.total });
}

async function stop() {
  stopAll();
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
  if (!folder) throw new Error("usage: bun draw/draw.js <folder> [--update]");
  if ((await realpath(folder)) === (await realpath(homedir()))) throw new Error("the home folder is not a project: pick one");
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
    await report({ step: progress.step === "stopped" ? "stopped" : "failed", error: error.message });
    process.exitCode = 1;
  } finally {
    await letGo();
  }
}

await main();
