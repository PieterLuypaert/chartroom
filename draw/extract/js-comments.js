const MARKS = /['"`/]/g;
const REGEX_AFTER = /(?:^|[(,=:[!&|?{;\n]|=>|\b(?:return|typeof|case))[ \t]*$/;
const REGEX = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//y;
const LOOK_BACK = 40;

export function endOfQuoted(text, start) {
  for (let at = start + 1; at < text.length && text[at] !== "\n"; at += 1) {
    if (text[at] === "\\") at += 1;
    else if (text[at] === text[start]) return at + 1;
  }
  return start + 1;
}

export function endOfTemplate(text, start) {
  for (let at = start + 1; at < text.length; at += 1) {
    if (text[at] === "\\") at += 1;
    else if (text[at] === "`") return at + 1;
    else if (text[at] === "$" && text[at + 1] === "{") at = endOfHole(text, at + 2) - 1;
  }
  return start + 1;
}

export function endOfHole(text, start) {
  let depth = 1;
  for (let at = start; at < text.length; at += 1) {
    const char = text[at];
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (char === "`") at = endOfTemplate(text, at) - 1;
    else if (char === '"' || char === "'") at = endOfQuoted(text, at) - 1;
    if (!depth) return at + 1;
  }
  return start;
}

export function endOfRegex(text, start, after = REGEX_AFTER) {
  if (!after.test(text.slice(Math.max(0, start - LOOK_BACK), start))) return start + 1;
  REGEX.lastIndex = start;
  return REGEX.test(text) ? REGEX.lastIndex : start + 1;
}

function endOfComment(text, start) {
  if (text[start + 1] === "*") {
    const end = text.indexOf("*/", start + 2);
    return end < 0 ? 0 : end + 2;
  }
  // A URL in the text of a page is not in quotes.
  if (text[start + 1] !== "/" || text[start - 1] === ":") return 0;
  const end = text.indexOf("\n", start);
  return end < 0 ? text.length : end;
}

// Every line keeps its number.
export function withoutJsComments(text) {
  const kept = [];
  let from = 0;
  MARKS.lastIndex = 0;
  for (let mark = MARKS.exec(text); mark; mark = MARKS.exec(text)) {
    const at = mark.index;
    const end = mark[0] === "/" ? endOfComment(text, at) : 0;
    if (end) {
      kept.push(text.slice(from, at), " ", "\n".repeat(text.slice(at, end).split("\n").length - 1));
      from = end;
    }
    MARKS.lastIndex = end || (mark[0] === "/" ? endOfRegex(text, at) : mark[0] === "`" ? endOfTemplate(text, at) : endOfQuoted(text, at));
  }
  return kept.length ? kept.join("") + text.slice(from) : text;
}
