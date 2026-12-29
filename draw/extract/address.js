import { endOfHole, endOfQuoted, endOfTemplate } from "./js-comments.js";

const HOLE = "${p}";
const SPACE = /\s*/y;
const PLUS = /\s*\+\s*/y;
const VARIABLE = /(?:[\w$.?!]|\[[^\]]*\]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/y;
const PYTHON_QUOTE = /([rbuf]{0,2})("""|'''|"|')/iy;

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
  const end = endOfTemplate(text, start);
  if (end === start + 1) return null;
  let words = "";
  for (let at = start + 1; at < end - 1; at += 1) {
    if (text[at] === "$" && text[at + 1] === "{") {
      words += HOLE;
      at = endOfHole(text, at + 2) - 1;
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

// The rest of a call's arguments, and the same without what is inside a second pair of brackets.
export function argumentsAfter(text, from) {
  let outer = "";
  let depth = 0;
  for (let at = from; at < text.length; at += 1) {
    const char = text[at];
    if (char === ")" && !depth) return { all: text.slice(from, at), outer };
    if (/[([{]/.test(char)) depth += 1;
    const end = char === "`" ? endOfTemplate(text, at) : char === '"' || char === "'" ? endOfQuoted(text, at) : at + 1;
    if (depth < 2) outer += text.slice(at, end);
    if (/[)\]}]/.test(char)) depth -= 1;
    at = end - 1;
  }
  return null;
}
