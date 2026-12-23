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

function failureIn(out, err, code) {
  let result = null;
  try {
    result = JSON.parse(out);
  } catch {
    return code === 0 ? null : `${err}\n${out}`;
  }
  return code !== 0 || result?.is_error ? `${err}\n${result?.result ?? ""}` : null;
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
  const timer = setTimeout(() => child.kill(), CALL_MS);
  try {
    const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    if (isStopping) throw Object.assign(new Error("the drawing was stopped"), { isFinal: true });
    const limit = limitIn(failureIn(out, err, code) ?? "");
    if (limit) {
      stopAll();
      throw Object.assign(new Error(limit.words), { isFinal: true, limit });
    }
    if (child.signalCode) throw new Error(`claude took longer than ${CALL_MS / 60000} minutes and was stopped`);
    if (code !== 0) throw new Error(`claude ended with ${code}: ${tail(err || out)}`);
    let result;
    try {
      result = JSON.parse(out);
    } catch (error) {
      throw new Error(`claude's answer was not JSON (${error.message}): ${tail(out)}`);
    }
    if (result.is_error) throw new Error(`claude could not answer: ${tail(String(result.result ?? result.subtype))}`);
    if (!result.structured_output) throw new Error("claude did not answer in the shape asked for");
    return result.structured_output;
  } finally {
    clearTimeout(timer);
    running.delete(child);
  }
}

const tail = (text) => text.trim().split("\n").slice(-3).join(" ").slice(-400);
