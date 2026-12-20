export const pluralOf = (word) => (/[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`);

export const camelize = (word) => word.split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("");

// Approximates Rails' inflections for common model names; only the last word of line_items changes.
const IRREGULAR = { people: "person", men: "man", women: "woman", children: "child", mice: "mouse", geese: "goose", oxen: "ox", teeth: "tooth", feet: "foot", criteria: "criterion", data: "datum", media: "medium", indices: "index", matrices: "matrix", vertices: "vertex", analyses: "analysis", crises: "crisis", theses: "thesis", shoes: "shoe", movies: "movie" };
const UNCOUNTABLE = new Set(["equipment", "information", "rice", "money", "species", "series", "fish", "sheep", "news", "jeans", "police", "metadata", "feedback", "staff"]);
const SINGULAR_ENDINGS = [
  [/(quiz)zes$/, "$1"],
  [/([^aeiouy]|qu)ies$/, "$1y"],
  [/(alias|status|bus|campus|virus|bonus|census)es$/, "$1"],
  [/(x|ch|ss|sh|zz)es$/, "$1"],
  [/(hive)s$/, "$1"],
  [/([lr])ves$/, "$1f"],
  [/([^f])ves$/, "$1fe"],
  [/(o)es$/, "$1"],
  [/(ss|us|is)$/, "$1"],
  [/s$/, ""],
];

export function singularOf(plural) {
  const at = plural.lastIndexOf("_") + 1;
  const last = plural.slice(at);
  if (UNCOUNTABLE.has(last)) return plural;
  const ending = SINGULAR_ENDINGS.find(([pattern]) => pattern.test(last));
  return plural.slice(0, at) + (IRREGULAR[last] ?? (ending ? last.replace(...ending) : last));
}
