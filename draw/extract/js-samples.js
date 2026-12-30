import { endOfHole, endOfQuoted, endOfRegex, endOfTemplate } from "./js-comments.js";

const QUOTES = /['"`/]/g;
const LOOK_BACK = 40;
// A lone ` in the text of a page starts no template string.
const TEMPLATE_AFTER = /(?:^|[\w$)\]]|[(,=:[!&|?{}<>;+\n]\s*|\b(?:return|typeof|case|default|await|yield|throw)\s+)$/;
// An address has no space before its query, and no quote before its first part.
const ADDRESS = /^(?:[^\s'"?]*|(?:\/|\w+:|\$)[^\s?]*)(?:\?|$)/;

// A template string often holds sample code or a page. Its words are left out unless they are an address, the code in ${…} stays, and every line keeps its number.
export function withoutSamples(text) {
  if (!text.includes("`")) return text;
  const kept = [];
  const ends = new Map();
  let from = 0;
  const quotes = new RegExp(QUOTES);
  for (let quote = quotes.exec(text); quote; quote = quotes.exec(text)) {
    const at = quote.index;
    const end = quote[0] === "/" ? endOfRegex(text, at) : quote[0] === "`" ? endOfTemplate(text, at, ends) : endOfQuoted(text, at);
    if (quote[0] === "`" && end > at + 1 && TEMPLATE_AFTER.test(text.slice(Math.max(0, at - LOOK_BACK), at))) {
      kept.push(text.slice(from, at), codeOf(text.slice(at, end)));
      from = end;
    }
    quotes.lastIndex = end;
  }
  return kept.join("") + text.slice(from);
}

function codeOf(template) {
  const pieces = piecesOf(template);
  if (ADDRESS.test(pieces.map(({ words }) => words ?? "$").join(""))) return template;
  return `\`${pieces.map(({ words, code }) => (code === undefined ? "\n".repeat(words.split("\n").length - 1) : `\${${withoutSamples(code)}}`)).join("")}\``;
}

function piecesOf(template) {
  const pieces = [];
  const ends = new Map();
  let from = 1;
  for (let at = 1; at < template.length - 1; at += 1) {
    if (template[at] === "\\") at += 1;
    else if (template[at] === "$" && template[at + 1] === "{") {
      const end = endOfHole(template, at + 2, ends);
      pieces.push({ words: template.slice(from, at) }, { code: template.slice(at + 2, end - 1) });
      from = end;
      at = end - 1;
    }
  }
  return [...pieces, { words: template.slice(from, -1) }];
}
