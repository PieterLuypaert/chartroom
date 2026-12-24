const LONGEST_TITLE = 60;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const BOLD_START = /^\*\*([^*]+)\*\*(:?)\s*(.*)$/;

function titleIn(line) {
  const [, bold = "", colon = "", rest = ""] = BOLD_START.exec(line.trimEnd()) ?? [];
  const words = bold.trim().replace(/:$/, "").trim();
  if (!words || words.length > LONGEST_TITLE) return null;
  return rest && !colon && !bold.trim().endsWith(":") ? null : { words, rest };
}

// Herdr's own font, Geist, comes in one weight: bold looks like the text around it, and a heading shows by its size.
export function withHeadings(markdown) {
  const lines = [];
  let fence = null;
  let canOpen = true;
  for (const line of markdown.split("\n")) {
    const mark = FENCE.exec(line)?.[1] ?? null;
    const title = canOpen && !fence ? titleIn(line) : null;
    if (title) lines.push(`#### ${title.words}`, ...(title.rest ? ["", title.rest] : []));
    else lines.push(line);
    if (fence && mark?.startsWith(fence)) fence = null;
    else if (!fence) fence = mark;
    canOpen = Boolean(title) || !line.trim();
  }
  return lines.join("\n");
}
