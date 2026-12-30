import { endOfRegex } from "./js-comments.js";

const afterBackslash = (text, at) => (text[at] === "\\" ? 2 : 0);
const afterQuote = (text, at) => (text[at] === '"' && text[at + 1] === '"' ? 2 : 0);
const CLOSES = { "(": ")", "[": "]", "{": "}", "<": ">" };

const C_COMMENTS = /\/\/.*|\/\*[\s\S]*?\*\//y;
const HASH_COMMENT = /(?<![^\s;,()[\]{}])#.*/y;
const RUBY_COMMENTS = /(?<![^\s;,()[\]{}])#.*|(?<![^\n])=begin\b[\s\S]*?\n=end\b.*|(?<![^\n])__END__\r?(?:\n[\s\S]*|$(?![\s\S]))/y;

const PLAIN = [[/"/y, () => ({ close: '"' })], [/'/y, () => ({ close: "'" })]];
// How each language opens a text, and what ends it, holds code in it, or goes before a quote that does not end it.
const LANGS = {
  java: { comments: C_COMMENTS, texts: [[/"""/y, () => ({ close: '"""', isLong: true })], ...PLAIN] },
  kotlin: {
    comments: C_COMMENTS,
    texts: [[/"""/y, () => ({ close: '"""', isLong: true, hole: "${", skip: null })], [/"/y, () => ({ close: '"', hole: "${" })], [/'/y, () => ({ close: "'" })], [/`(?=[^`\n]* )/y, () => ({ close: "`" })]],
  },
  csharp: {
    comments: C_COMMENTS,
    texts: [
      [/(\$@|@\$|@)"/y, (m) => ({ close: '"', isLong: true, skip: afterQuote, ...(m[1] !== "@" && { hole: "{" }) })],
      [/(\$*)("{3,})/y, (m) => ({ close: m[2], isLong: true, skip: null, ...(m[1] && { hole: "{".repeat(m[1].length) }) })],
      [/\$"/y, () => ({ close: '"', hole: "{" })],
      ...PLAIN,
    ],
  },
  swift: { comments: C_COMMENTS, texts: [[/(#*)("""|")/y, ([, marks, quote]) => ({ close: `${quote}${marks}`, isLong: quote !== '"', hole: `\\${marks}(`, ...(marks && { skip: null }) })]] },
  ruby: {
    comments: RUBY_COMMENTS,
    texts: [
      [/"/y, () => ({ close: '"', hole: "#{" })], [/'/y, () => ({ close: "'" })], [/`/y, () => ({ close: "`", hole: "#{" })],
      [/(?<!\w)%([wWiIqQr])([[({<|!/])/y, (m) => ({ close: CLOSES[m[2]] ?? m[2], open: CLOSES[m[2]] && m[2], isLong: true, ...(/[WIQr]/.test(m[1]) && { hole: "#{" }) })],
    ],
    heredoc: /<<(?:[~-](["'`]?)([A-Za-z_]\w*)\1|(["'`]?)([A-Z_]\w*)\3)/y,
  },
  elixir: {
    comments: HASH_COMMENT,
    // ~H and the like hold a page with code in it.
    texts: [
      [/~([HLEF])("""|'''|")/y, (m) => ({ close: m[2], isLong: true, isCode: true })],
      [/~([a-z]|[A-Z]+)("""|'''|["'([{<|/])/y, (m) => ({ close: CLOSES[m[2]] ?? m[2], isLong: true, ...(/[a-z]/.test(m[1]) ? { hole: "#{" } : { skip: null }) })],
      [/"""|'''/y, (m) => ({ close: m[0], isLong: true, hole: "#{" })], [/"/y, () => ({ close: '"', hole: "#{" })], [/(?<!\w)\?\\?["'#]/y, () => null], [/'/y, () => ({ close: "'", hole: "#{" })],
    ],
  },
};
const MARKS = { java: /["'/]/g, kotlin: /["'`/]/g, csharp: /[$@"'/]/g, swift: /[#"/]/g, ruby: /["'`#%/<=_\n]/g, elixir: /[~"'#?]/g };
const BRACKETS = /[(){}]/;
const RUBY_REGEX_AFTER = /(?:^|[(,=:[!&|?{;\n~<>]|\b(?:and|case|elsif|if|not|or|return|then|unless|until|when|while))[ \t]*$/;
const MAX_DEPTH = 8;

// The code of a file, for the names it writes: without its comments and the words of its texts, with the code a text holds, as in "#{order.total}".
export function codeOnly(text, lang) {
  return codeFrom({ text, lang, rules: LANGS[lang] }, 0, null, 0).code;
}

// Up to the bracket that closes a hole, or to the end of the file. Null for a hole that nothing closes.
function codeFrom(file, start, closer, depth) {
  const { text } = file;
  const marks = closer ? new RegExp(`${MARKS[file.lang].source}|${BRACKETS.source}`, "g") : new RegExp(MARKS[file.lang]);
  const kept = [];
  const heredocs = [];
  let from = start;
  let open = 0;
  marks.lastIndex = start;
  for (let mark = marks.exec(text); mark; mark = marks.exec(text)) {
    const at = mark.index;
    if (closer && BRACKETS.test(mark[0])) {
      if (!open && text.startsWith(closer, at)) return { code: kept.join("") + text.slice(from, at), end: at + closer.length };
      open += "({".includes(mark[0]) ? 1 : -1;
      continue;
    }
    const piece = mark[0] === "\n" ? bodiesAt(file, at, heredocs, depth) : pieceAt(file, at, heredocs, depth);
    if (piece === "unclosed" && closer) return null;
    if (!piece?.end) continue;
    kept.push(text.slice(from, at), piece.code);
    from = piece.end;
    marks.lastIndex = piece.end;
  }
  return closer ? null : { code: kept.join("") + text.slice(from), end: text.length };
}

const matchAt = (pattern, text, at) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

function pieceAt(file, at, heredocs, depth) {
  const { text, rules, lang } = file;
  const comment = matchAt(rules.comments, text, at);
  if (comment) return { code: " ", end: at + comment[0].length };
  if (rules.heredoc && text[at] === "<") return heredocAt(file, at, heredocs);
  if (lang === "ruby" && text[at] === "/") {
    const end = endOfRegex(text, at, RUBY_REGEX_AFTER);
    return end > at + 1 ? { code: wordless(file, text.slice(at, end), depth), end } : null;
  }
  for (const [pattern, ruleOf] of rules.texts) {
    const opened = matchAt(pattern, text, at);
    if (!opened) continue;
    const rule = ruleOf(opened);
    const from = at + opened[0].length;
    return rule ? textFrom(file, from, rule, depth) ?? "unclosed" : { code: " ", end: from };
  }
  return null;
}

function textFrom(file, start, { close, open, isLong, isCode, hole, skip = afterBackslash }, depth) {
  const { text } = file;
  const holes = [];
  let nested = 0;
  for (let at = start; at < text.length; at += 1) {
    if (!isLong && text[at] === "\n") return null;
    if (hole && text.startsWith(hole, at)) {
      if (hole === "{" && text[at + 1] === "{") at += 1;
      else {
        const code = depth < MAX_DEPTH ? codeFrom(file, at + hole.length, hole.replace(/^[^({]+/, "").replaceAll("(", ")").replaceAll("{", "}"), depth + 1) : null;
        if (!code) return null;
        holes.push(` ${code.code} `);
        at = code.end - 1;
      }
      continue;
    }
    const skipped = skip?.(text, at) ?? 0;
    if (skipped) at += skipped - 1;
    else if (close && text.startsWith(close, at) && !nested) return { code: isCode ? text.slice(start, at) : `"${holes.join("")}"`, end: at + close.length };
    else if (open && text[at] === open) nested += 1;
    else if (open && text[at] === close) nested -= 1;
  }
  return close ? null : { code: holes.join(""), end: text.length };
}

const wordless = (file, text, depth) => textFrom({ ...file, text }, 0, { isLong: true, hole: "#{" }, depth)?.code ?? "";

// Ruby: the words of <<~SQL stand on the lines below it, up to its name.
function heredocAt({ text }, at, heredocs) {
  const m = matchAt(LANGS.ruby.heredoc, text, at);
  if (!m) return null;
  heredocs.push({ name: m[2] ?? m[4], isPlain: (m[1] || m[3]) === "'" });
  return { code: '""', end: at + m[0].length };
}

function bodiesAt(file, at, heredocs, depth) {
  const { text } = file;
  let end = at;
  let code = "";
  for (const { name, isPlain } of heredocs.splice(0)) {
    const last = matchAt(new RegExp(`\\n[ \\t]*${name}\\b`, "g"), text, end);
    if (!last) continue;
    if (!isPlain) code += wordless(file, text.slice(end, last.index), depth);
    end = last.index + last[0].length;
  }
  return end > at ? { code: `${code}\n`, end } : null;
}
