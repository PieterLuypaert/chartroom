import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const args = process.argv.slice(2);
const schema = JSON.parse(args[args.indexOf("--json-schema") + 1]);
const prompt = await new Response(Bun.stdin.stream()).text();
const log = (line) => process.env.FAKE_CLAUDE_LOG && appendFileSync(process.env.FAKE_CLAUDE_LOG, `${line}\n`);

if (process.env.FAKE_CLAUDE_FAIL) {
  console.error("Not logged in");
  process.exit(1);
}

const described = () => readFileSync(process.env.FAKE_CLAUDE_LOG, "utf8").split("\n").filter((line) => line.startsWith("describe ")).length;
const isPast = (count) => Boolean(count) && prompt.includes("\nFILE ") && described() >= Number(count);

if (isPast(process.env.FAKE_CLAUDE_LIMIT_AFTER) || (process.env.FAKE_CLAUDE_LIMIT_AFTER === "scan" && schema.properties.parts)) {
  log("limit");
  console.log(JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "You've hit your session limit · resets 3pm (Europe/Brussels)" }));
  process.exit(1);
}
if (isPast(process.env.FAKE_CLAUDE_BUSY_AFTER)) {
  console.error("API Error: 529 Overloaded");
  process.exit(1);
}
if (isPast(process.env.FAKE_CLAUDE_HANG_AFTER) || (process.env.FAKE_CLAUDE_HANG_ON && prompt.includes(`\nFILE ${process.env.FAKE_CLAUDE_HANG_ON} `))) {
  process.on("SIGTERM", () => {
    log("cut off");
    process.exit(1);
  });
  log("hang");
  await Bun.sleep(60000);
}

function parts() {
  log("parts");
  for (const [from, to] of Object.entries(JSON.parse(process.env.FAKE_CLAUDE_MOVES ?? "{}"))) to ? renameSync(from, to) : rmSync(from);
  const writes = Object.entries(JSON.parse(process.env.FAKE_CLAUDE_WRITES ?? "{}"));
  // sh compares the dates of files in whole seconds on a Mac.
  if (writes.length) Bun.sleepSync(1100);
  for (const [path, text] of writes) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  const pathsOf = JSON.parse(process.env.FAKE_CLAUDE_PATHS ?? "{}");
  const tops = [...prompt.matchAll(/^(\w[\w-]*)\/ {2}\d+ files/gm)].map((m) => m[1]);
  return {
    project: { name: "Tide Tables", summary: "Tides for every port." },
    parts: tops.map((top) => ({ id: top, parent: null, label: `The ${top}`, kind: top === "web" ? "ui" : "service", summary: `Everything in ${top}.`, paths: pathsOf[top] ?? [`${top}/**`] })),
    outside: [
      ...(prompt.includes("stripe (") ? [{ id: "stripe", label: "Stripe", summary: "Card payments.", packages: ["stripe"], hosts: [], programs: [] }] : []),
      ...(/^Programs the code runs.*\bgit \(/m.test(prompt) ? [{ id: "git", label: "Git", summary: "The code's history.", packages: [], hosts: [], programs: ["git"] }] : []),
    ],
    links: [],
  };
}

function describedFiles() {
  const files = [...prompt.matchAll(/^FILE (\S+) \(/gm)].map((m) => m[1]);
  const endpoints = [...prompt.matchAll(/^ {2}ENDPOINT (.+)$/gm)].map((m) => m[1]);
  log(`describe ${files.join(" ")}`);
  return {
    files: files.slice(Number(process.env.FAKE_CLAUDE_LEAVE_OUT ?? 0)).map((path) => ({ path, name: `Named ${path.split("/").pop()}`, description: `What ${path} does.` })),
    endpoints: endpoints.map((key) => ({ key, name: `Asks ${key.split(" ")[1]}`, description: "Answers a question." })),
  };
}

function answered() {
  const cards = [...prompt.matchAll(/^CARD (\S+)/gm)].map((m) => m[1]);
  const model = args.includes("--model") ? args[args.indexOf("--model") + 1] : "default";
  const earlier = [...prompt.matchAll(/^Earlier question: (.*)$/gm)].map((m) => ` after ${m[1]}`).join("");
  log(`ask ${/^Question: (.*)$/m.exec(prompt)?.[1] ?? ""} [on ${model}]${earlier}`);
  return { answer: `  It is about ${cards.slice(0, 2).join(" and ")}.  `, cards: [...cards.slice(0, 2), "n:not-on-the-chart"] };
}

const answer = schema.properties.parts ? parts() : schema.properties.answer ? answered() : describedFiles();
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: JSON.stringify(answer), structured_output: answer }));
