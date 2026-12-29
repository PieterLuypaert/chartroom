const QUOTED = String.raw`"[^"\\\n]*(?:\\[\s\S][^"\\\n]*)*"|'[^'\\\n]*(?:\\[\s\S][^'\\\n]*)*'`;
const PYTHON = new RegExp(String.raw`"""[\s\S]*?"""|'''[\s\S]*?'''|${QUOTED}|(#.*)`, "g");
const GO = new RegExp(String.raw`\x60[^\x60]*\x60|${QUOTED}|(\/\/.*|\/\*[\s\S]*?\*\/)`, "g");
// What stands between ?> and <?php is the page, not code.
const PHP = /(?<![\s\S])[\s\S]*?<\?|\?>[\s\S]*?(?:<\?|(?![\s\S]))|"[^"\\]*(?:\\[\s\S][^"\\]*)*"|'[^'\\]*(?:\\[\s\S][^'\\]*)*'|<<<\s*(['"]?)(\w+)\1\n[\s\S]*?\n\s*\2\b|\/\*\*[\s\S]*?\*\/|(\/\*[\s\S]*?\*\/|(?:\/\/|#(?!\[)).*?(?=\?>|$))/gm;

// Every line keeps its number.
const blank = (comment) => ` ${"\n".repeat(comment.split("\n").length - 1)}`;

export const withoutPythonComments = (text) => text.replace(PYTHON, (whole, comment) => (comment ? blank(comment) : whole));
export const withoutGoComments = (text) => text.replace(GO, (whole, comment) => (comment ? blank(comment) : whole));
// The code alone, for the names it writes. A string leaves an empty one.
export const goCode = (text) => text.replace(GO, (_whole, comment) => (comment ? blank(comment) : '""'));

// Symfony reads @Route in a doc comment, but no attribute there.
export const withoutPhpComments = (text) => text.replace(PHP, (whole, _quote, _name, comment) => (comment ? blank(comment) : whole.startsWith("/**") ? whole.replaceAll("#[", "  ") : whole));

// The same for PHP, without the page around it.
export const phpCode = (text) => text.replace(PHP, (whole) => (/^(?:["']|<<<)/.test(whole) ? "''" : " "));
