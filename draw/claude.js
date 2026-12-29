const CLAUDE = process.env.CHARTROOM_CLAUDE || "claude";
const CALL_MS = 15 * 60 * 1000;
const running = new Set();
let isStopping = false;

// The claude CLI has no error code for a full limit, only words.
const LIMIT = /\byou['’]ve hit your\b[^.\n]{0,60}\blimit\b|\byou['’]re out of (?:extra )?usage\b|\bout of usage credits\b|\busage limit reached\b|\bcredit balance (?:is )?too low\b/i;
const RESETS = /\bresets?\s+(?:at\s+|on\s+)?([^·∙|\n(.]+)/i;

export function limitIn(said) {
  if (!LIMIT.test(said)) return null;
  const when = RESETS.exec(said)?.[1].trim();
  const resets = !when ? null : /^\d/.test(when) ? `at ${when}` : /^[A-Z]/.test(when) ? `on ${when}` : when;
  return { resets, words: `Your Claude's usage limit was reached.${resets ? ` It resets ${resets}.` : ""}` };
}

function answerIn(out) {
  try {
    return { answer: JSON.parse(out) };
  } catch (error) {
    return { answer: null, notJson: error.message };
  }
}

const saidIn = (answer) => String(answer?.result ?? "").trim();

function failureIn({ answer, notJson }, out, err, code) {
  if (notJson) return code === 0 ? null : `${err}\n${out}`;
  return code !== 0 || answer?.is_error ? `${err}\n${saidIn(answer)}` : null;
}

function whyFailed({ answer }, out, err, code) {
  if (saidIn(answer)) return tail(saidIn(answer));
  return `claude ended with ${code}: ${answer?.subtype ?? tail(err || out)}`;
}

export function stopAll() {
  isStopping = true;
  for (const child of running) child.kill();
}

export async function askClaude({ cwd, prompt, schema, model = null, tools = [] }) {
  try {
    return await callOnce({ cwd, prompt, schema, model, tools });
  } catch (error) {
    if (error.isFinal) throw error;
    console.log(`chartroom: asking Claude again after: ${error.message}`);
    return callOnce({ cwd, prompt, schema, model, tools });
  }
}

async function callOnce({ cwd, prompt, schema, model, tools }) {
  if (isStopping) throw Object.assign(new Error("the drawing was stopped"), { isFinal: true });
  // claude -p checks the answer against --json-schema itself.
  const args = ["-p", "--output-format", "json", "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "", "--tools", tools.join(","), "--json-schema", JSON.stringify(schema)];
  if (tools.length) args.push("--allowedTools", ...tools);
  if (model) args.push("--model", model);
  const child = Bun.spawn([CLAUDE, ...args], { cwd, stdin: new Blob([prompt]), stdout: "pipe", stderr: "pipe" });
  running.add(child);
  let isTooLong = false;
  const timer = setTimeout(() => {
    isTooLong = true;
    child.kill();
  }, CALL_MS);
  try {
    const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    if (isStopping) throw Object.assign(new Error("the drawing was stopped"), { isFinal: true });
    const said = answerIn(out);
    const limit = limitIn(failureIn(said, out, err, code) ?? "");
    if (limit) {
      stopAll();
      throw Object.assign(new Error(limit.words), { isFinal: true, limit });
    }
    if (isTooLong) throw new Error(`claude took longer than ${CALL_MS / 60000} minutes and was stopped`);
    if (child.signalCode) throw new Error(`the system stopped claude (${child.signalCode})`);
    if (code !== 0 || said.answer?.is_error) throw new Error(whyFailed(said, out, err, code));
    if (said.notJson) throw new Error(`claude's answer was not JSON (${said.notJson}): ${tail(out)}`);
    if (!said.answer?.structured_output) throw new Error("claude did not answer in the shape asked for");
    return said.answer.structured_output;
  } finally {
    clearTimeout(timer);
    running.delete(child);
  }
}

const tail = (text) => text.trim().split("\n").slice(-3).join(" ").slice(-400);
