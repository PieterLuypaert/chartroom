// A line that ends in a comma or an option's name, or in a list that is still open, goes on below.
const GOES_ON = /(?:,|=>|\w:|\\)$|\[[^\]/]*$/;
const TOKENS = /(['"])(?:\\.|(?!\1).)*\1|\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\])*\/|%\w?\{(?:[^{}]|\{[^{}]*\})*\}|(?<![\w:.])(?:do\b(?:\s*\|[^|]*\|)?|end\b(?:\s+(?:if|unless)\s.*)?)(?![:\w?!])|[{};]/g;
const OPENS_BLOCK = /[\w)\]'"?!]\s*$/;
const IS_GIVEN_BLOCK = /(?:->\s*(?:\([^()]*\)|[\w\s,]*)|\b(?:lambda|proc|Proc\.new)|\bredirect(?:\([^()]*\))?)\s*$/;

// Routes are read a statement at a time, each block with a do and an end on a line of its own, however the file writes it: member { get :player }.
export function statementsOf(text) {
  const statements = [];
  let open = null;
  text.split("\n").forEach((raw, at) => {
    const code = raw.trimEnd().replace(/(^|\s)#(?!\{).*$/, "").trimEnd();
    if (!code) return;
    const whole = open ? { code: `${open.code.replace(/\\$/, "")} ${code.trimStart()}`, line: open.line } : { code, line: at + 1 };
    const { lines, isHashOpen } = inBlocks(whole.code);
    open = isHashOpen || GOES_ON.test(whole.code) ? whole : null;
    if (!open) statements.push(...lines.map((one) => ({ code: one, line: whole.line })));
  });
  return open ? [...statements, open] : statements;
}

function inBlocks(code) {
  const braces = [];
  const spread = code.replace(TOKENS, (token, _quote, at) => {
    if (token === ";") return "\n";
    if (/^do\b/.test(token)) return "do\n";
    if (/^end\b/.test(token)) return "\nend\n";
    if (token === "}") return braces.pop() === "hash" ? token : "\nend\n";
    if (token !== "{") return token;
    const before = code.slice(0, at);
    braces.push(OPENS_BLOCK.test(before) && !IS_GIVEN_BLOCK.test(before) ? "block" : "hash");
    return braces.at(-1) === "hash" ? token : " do\n";
  });
  return { lines: spread.split("\n").map((line) => line.replace(/^\s*\|[^|]*\|/, "").trim()).filter(Boolean), isHashOpen: braces.includes("hash") };
}
