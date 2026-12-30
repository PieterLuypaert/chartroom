import { endOfHole, endOfQuoted, endOfRegex, endOfTemplate } from "./js-comments.js";

const HOLE = "${p}";
const SPACE = /\s*/y;
const PLUS = /\s*\+\s*/y;
const VARIABLE = /(?:(?:new|await)\s+)*(?:[\w$.?!]|\[[^\]]*\]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/y;
const PYTHON_QUOTE = /([rbuf]{0,2})("""|'''|"|')/iy;

// Every call in a file asks for the ends of the same template strings.
let last = { text: null, ends: null };
const endsIn = (text) => {
  if (last.text !== text) last = { text, ends: new Map() };
  return last.ends;
};

const matchAt = (pattern, text, at) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

// What a request asks, as the code writes it: strings and variables joined with +, each variable part as ${p}.
export function addressAt(text, from, stringAt) {
  let path = null;
  let end = from;
  for (let at = from + matchAt(SPACE, text, from)[0].length; ; ) {
    const string = stringAt(text, at);
    const piece = string ?? matchAt(VARIABLE, text, at)?.[0];
    if (!piece) return path === null ? null : { path, end };
    end = string ? string.end : at + piece.length;
    if (string) path = (path ?? "") + string.words;
    else if (path === null || /[^/]\/$/.test(path)) path = (path ?? "") + HOLE;
    const plus = matchAt(PLUS, text, end);
    if (!plus) return { path, end };
    at = end + plus[0].length;
  }
}

export function jsStringAt(text, at) {
  if (text[at] === "`") return templateAt(text, at);
  if (text[at] !== '"' && text[at] !== "'") return null;
  const end = endOfQuoted(text, at);
  return end > at + 1 ? { words: text.slice(at + 1, end - 1), end } : null;
}

function templateAt(text, start) {
  const ends = endsIn(text);
  const end = endOfTemplate(text, start, ends);
  if (end === start + 1) return null;
  let words = "";
  for (let at = start + 1; at < end - 1; at += 1) {
    if (text[at] === "$" && text[at + 1] === "{") {
      words += HOLE;
      at = endOfHole(text, at + 2, ends) - 1;
    } else words += text[at];
  }
  return { words, end };
}

// A quote in the hole of an f-string does not end it: f"/orders/{order['id']}".
export function pythonStringAt(text, start) {
  const opened = matchAt(PYTHON_QUOTE, text, start);
  if (!opened) return null;
  const [whole, marks, quote] = opened;
  const isFilled = /f/i.test(marks);
  let words = "";
  let depth = 0;
  for (let at = start + whole.length; at < text.length; at += 1) {
    if (!depth && text.startsWith(quote, at)) return { words, end: at + quote.length };
    if (text[at] === "\n" && quote.length === 1) return null;
    if (isFilled && text[at] === "{" && ++depth === 1) words += HOLE;
    else if (depth && text[at] === "}") depth -= 1;
    else if (!depth) words += text[at];
  }
  return null;
}

const endOfPiece = (text, at) => {
  const char = text[at];
  if (char === "`") return endOfTemplate(text, at, endsIn(text));
  if (char === '"' || char === "'") return endOfQuoted(text, at);
  return char === "/" ? endOfRegex(text, at) : at + 1;
};

// The place of the bracket that closes a call, from just after the one that opens it.
export function closingOf(text, from) {
  for (let at = from, depth = 0; at < text.length; at = endOfPiece(text, at)) {
    if (text[at] === ")" && !depth) return at;
    if (/[([{]/.test(text[at])) depth += 1;
    else if (/[)\]}]/.test(text[at])) depth -= 1;
  }
  return -1;
}

// The rest of a call's arguments, and the same without what is inside a second pair of brackets.
export function argumentsAfter(text, from) {
  const closes = closingOf(text, from);
  if (closes < 0) return null;
  let outer = "";
  for (let at = from, depth = 0; at < closes; ) {
    const end = endOfPiece(text, at);
    if (/[([{]/.test(text[at])) depth += 1;
    if (depth < 2) outer += text.slice(at, end);
    if (/[)\]}]/.test(text[at])) depth -= 1;
    at = end;
  }
  return { all: text.slice(from, closes), outer };
}
