import { LABEL_PAD, LABEL_SIZE, labelWords, RULE_AT } from "./band-labels.js";
import { NAME } from "./card-names.js";
import { DIMMED, groundOf, isMarkedBox, isPill, leadColor, wordsOn } from "./cards.js";
import { impactFor, litOn } from "./chart.js";
import { fromElk } from "./layout.js";
import { piecesOf, shareOf, widthOf } from "./letters.js";
import { BUSY_LINES, LINE_WIDTH, LIT_LINE_WIDTH, quietAlpha, ringRadius, rounded } from "./lines.js";
import { inSlices, sliceClock, straight } from "./slices.js";
import { iconOf, kindOf, plural, thin } from "./ui-kit.js";

const EDGE = 8;
const PAD = EDGE + 16;
const LEAST_WIDTH = 520;
const WIDEST_WORDS = 760;
const LINE = 1.618;
export const FONTS = "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const CODE_FONTS = "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace";
const ARROW = "chevron-right";

const round = (value) => Math.round(value * 10) / 10;

// XML 1.0 allows no control characters or half an emoji, not even escaped, and Safari crashes on a line separator in an SVG.
export const clean = (words) => String(words ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\ufffe\uffff]+/g, " ").replace(/[\ud800-\udfff]/gu, "\ufffd");

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export const escaped = (words) => clean(words).replace(/[&<>"]/g, (one) => ENTITIES[one]);

// macOS' own SVG reader draws a color of eight digits as black.
export function colored(name, color) {
  const [, solid, alpha] = /^(#[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color ?? "") ?? [null, color ?? "none", undefined];
  return `${name}="${escaped(solid)}"${alpha === undefined ? "" : ` ${name}-opacity="${Math.round((parseInt(alpha, 16) / 255) * 1000) / 1000}"`}`;
}

export function fitted(words, room, size) {
  const text = clean(words);
  return widthOf(text, size) <= room + size / 2 ? text : cutAt(text, room, size, shareOf);
}

// Every letter of the code font is as wide as the next, so what fits is known and not a guess.
const CODE_SHARE = 0.602;
const codeShareOf = (letter) => (letter < "\u2e80" ? CODE_SHARE : 1);

export function fittedCode(words, room, size) {
  const text = clean(words);
  return Array.from(text).reduce((width, letter) => width + codeShareOf(letter) * size, 0) <= room ? text : cutAt(text, room, size, codeShareOf);
}

function cutAt(text, room, size, share) {
  let kept = "";
  let width = share("…") * size;
  for (const letter of text) {
    width += share(letter) * size;
    if (width > room) break;
    kept += letter;
  }
  return `${kept.trimEnd()}…`;
}

export function wrapped(words, room, size) {
  const lines = [];
  for (const { piece, before } of piecesOf(clean(words))) {
    const longer = lines.length ? lines.at(-1) + before + piece : piece;
    if (lines.length && widthOf(longer, size) <= room) lines[lines.length - 1] = longer;
    else lines.push(fitted(piece, room, size));
  }
  return lines;
}

function text(words, { x, y, size, color, weight = null, more = "" }) {
  return `<text x="${round(x)}" y="${round(y + size * 0.36)}" font-size="${size}" ${colored("fill", color)}${weight ? ` font-weight="${weight}"` : ""}${more}>${escaped(words)}</text>`;
}

const box = (x, y, w, h, radius, paint) => `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}"${radius ? ` rx="${round(radius)}"` : ""} ${paint}/>`;

export const iconName = (path) => path.slice(path.lastIndexOf("/") + 1).replace(/\.svg$/, "");

export const iconsOf = (cards) => [...new Set([ARROW, ...cards.map((card) => iconName(iconOf(card)))])];

const GIVEN = new Set(["xmlns", "width", "height", "class", "id", "x", "y"]);

export function symbolOf(name, source) {
  const [, asked, inside] = /<svg\b([^>]*)>([^]*)<\/svg>/.exec(source ?? "") ?? [];
  if (inside === undefined) return "";
  const kept = [...asked.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].filter(([, key]) => !GIVEN.has(key) && !key.includes(":")).map(([, key, value]) => ` ${key}="${value}"`);
  return `<symbol id="${name}"${kept.join("")}>${inside.trim()}</symbol>`;
}

function icon(name, icons, { x, y, size, color }) {
  return icons.has(name) ? `<use href="#${name}" x="${round(x)}" y="${round(y)}" width="${round(size)}" height="${round(size)}" ${colored("color", color)}/>` : "";
}

function pathOf(line) {
  let data = "";
  const at = (letter, ...values) => {
    data += letter + values.map(round).join(" ");
    return pen;
  };
  const pen = { move_to: (x, y) => at("M", x, y), line_to: (x, y) => at("L", x, y), curve_to: (x, y, cx, cy) => at("Q", cx, cy, x, y) };
  rounded(pen, line.points);
  return data;
}

const strokes = (paths, color, width) => (paths.length ? `<path d="${paths.join("")}" fill="none" ${colored("stroke", color)} stroke-width="${width}"/>` : "");

const ringsOf = (line, t, color) => [line.points[0], line.points.at(-1)]
  .map(([x, y]) => `<circle cx="${round(x)}" cy="${round(y)}" r="${ringRadius(1)}" ${colored("fill", t.chrome)} ${colored("stroke", color)} stroke-width="1.2"/>`).join("");

function markOf(card, icons, t, { x, y, size, radius }) {
  const middle = { x: x + size / 2, y: y + size / 2 };
  return box(x, y, size, size, radius, colored("fill", t.accent)) + (card.isSource
    ? icon(iconName(iconOf(card)), icons, { x: middle.x - size * 0.3, y: middle.y - size * 0.3, size: size * 0.6, color: t.background })
    : text(String(card.impact.steps), { ...middle, size: round(size * 0.62), color: t.background, weight: 600, more: ' text-anchor="middle"' }));
}

function framed(card, t, isPicked, radius) {
  const width = card.isSource ? 2 : 1;
  const isLit = isPicked || card.isLighted || isMarkedBox(card);
  return box(card.x + width / 2, card.y + width / 2, card.w - width, card.h - width, radius - width / 2,
    `${colored("fill", groundOf(t, card, isPicked))} ${colored("stroke", isLit ? t.accent : t.border)}${width > 1 ? ` stroke-width="${width}"` : ""}`);
}

const nameOf = (card, { size, line }, { x, y, room, color, weight = null }) => card.names
  .map((words, index) => text(fitted(words, room, size), { x, y: y + (index - (card.names.length - 1) / 2) * line, size, color, weight })).join("");

function pill(card, icons, t, isPicked) {
  const middle = card.y + card.h / 2;
  const isMarked = isMarkedBox(card);
  const lead = isMarked ? markOf(card, icons, t, { x: card.x + 14, y: middle - 7.5, size: 15, radius: 7.5 }) : icon(iconName(iconOf(card)), icons, { x: card.x + 14, y: middle - 6.5, size: 13, color: t.muted });
  const x = card.x + 14 + (isMarked ? 15 : 13) + 7;
  const end = card.x + card.w - 12 - (card.isOpenable ? 18 : 0);
  return framed(card, t, isPicked, card.h / 2) + lead + nameOf(card, NAME.slim, { x, y: middle, room: end - x, color: t.muted })
    + (card.isOpenable ? icon(ARROW, icons, { x: end + 7, y: middle - 5.5, size: 11, color: t.dim }) : "");
}

function routeOf(route, more, t, { x, y, end }) {
  const chip = widthOf(route.m, 9.5) + 10;
  const rest = more > 0 ? `+${more}` : "";
  const room = end - x - chip - 6 - (rest ? widthOf(rest, 10.5) + 6 : 0);
  const path = fittedCode(route.p, room, 10.5);
  return box(x, y - 7.5, chip, 15, 3, colored("fill", thin(t.accent, "26"))) + text(route.m, { x: x + chip / 2, y, size: 9.5, color: t.accent, weight: 600, more: ' text-anchor="middle"' })
    + text(path, { x: x + chip + 6, y, size: 10.5, color: t.muted, more: ` font-family="${CODE_FONTS}"` })
    + (rest ? text(rest, { x: end, y, size: 10.5, color: t.dim, more: ' text-anchor="end"' }) : "");
}

function roomy(card, icons, t, isPicked, direction) {
  const isMarked = isMarkedBox(card);
  const { isTall, route, lines } = wordsOn(card, direction, 1);
  const first = leadColor(t, card);
  const size = isTall ? 11.8 : 11;
  const middle = card.y + card.h / 2;
  const x = card.x + 43;
  const end = card.x + card.w - 12;
  const lead = isMarked ? markOf(card, icons, t, { x: card.x + 15, y: middle - 10, size: 20, radius: 5 })
    : box(card.x + 15, middle - 10, 20, 20, 5, colored("fill", t.raised)) + icon(iconName(iconOf(card)), icons, { x: card.x + 19, y: middle - 6, size: 12, color: t.muted });
  const isLong = card.names.length > 1;
  const heights = [isLong ? card.names.length * NAME.inside.line : NAME.inside.size * LINE, ...lines.map(() => size * LINE), ...(route ? [10.5 * LINE] : [])];
  let top = middle - (heights.reduce((sum, one) => sum + one, 0) + 4 * (heights.length - 1)) / 2;
  const middles = heights.map((height) => {
    const at = top + height / 2;
    top += height + 4;
    return at;
  });
  return framed(card, t, isPicked, 9) + lead
    + nameOf(card, NAME.inside, { x, y: middles[0], room: end - x - (card.isOpenable ? 20 : 0), color: t.foreground, weight: 600 })
    + (card.isOpenable ? icon(ARROW, icons, { x: end - 12, y: middles[0] - 6 - (isLong ? NAME.inside.line / 2 : 0), size: 12, color: t.dim }) : "")
    + lines.map((line, index) => text(fitted(line, end - x, size), { x, y: middles[index + 1], size, color: first && index === 0 ? first : isTall ? t.muted : t.dim, weight: first && index === 0 ? 500 : null })).join("")
    + (route ? routeOf(route, card.routes.length - 1, t, { x, y: middles.at(-1), end }) : "");
}

const drawnCard = (card, icons, t, isPicked, direction) => (isPill(card) ? pill(card, icons, t, isPicked) : roomy(card, icons, t, isPicked, direction));

const bandParts = (laid, t) => ({
  rules: laid.bands.map((band) => box(band.x, band.y + RULE_AT, band.w, 1, 0, colored("fill", t.border))).join(""),
  grounds: laid.bands.map((band) => box(band.labelX, band.y + 1, widthOf(labelWords(band), LABEL_SIZE) + 2 * LABEL_PAD, 16, 4, colored("fill", t.chrome))),
  labels: laid.bands.map((band) => text(`${band.label} ${band.count}`, { x: band.labelX + LABEL_PAD, y: band.y + RULE_AT, size: LABEL_SIZE, color: t.dim, weight: 500 })),
});

function* pausing(clock) {
  if (!clock.isDue()) return;
  yield;
  clock.restart();
}

function headingOf({ name, part, summary, cards, about, tone }, t, room) {
  const kind = `${part ? kindOf(part).word : "the whole app"} · ${plural(cards, "card")}`;
  let y = 18;
  const rows = [];
  const row = (words, size, height, color, weight) => {
    rows.push(text(words, { x: PAD, y: y + height / 2, size, color, weight }));
    y += height;
  };
  row(kind, 13, 21, t.muted, null);
  y += 4;
  row(fitted(name, room, 24), 24, 36, t.foreground, 600);
  y += 4;
  for (const line of wrapped(summary, room, 13)) row(line, 13, 20, t.muted, null);
  if (about) {
    y += 6;
    row(fitted(about, room, 13), 13, 20, t[tone], 600);
  }
  return { rows: rows.join(""), height: y + 4 };
}

function* pictureSteps({ t, level, elk, direction, name, part = null, summary = "", about = "", tone = "accent", selected = null, lighted = new Set(), changes = null, impact = null, icons = new Map(), mark = "" }, sliceMs) {
  const clock = sliceClock(sliceMs);
  const laid = fromElk(level, { ...elk, direction }, { zoom: 1, viewWidth: 0, insideLabel: part ? "Inside" : "Parts" });
  const lit = new Set(litOn(laid.lines, { selected, lighted, impact }));
  const isFocused = Boolean(selected || lighted.size || impact);
  const dim = thin(t.dim, quietAlpha(laid.lines.length > BUSY_LINES, isFocused));
  const width = Math.ceil(Math.max(laid.width + 2 * EDGE, LEAST_WIDTH));
  const heading = headingOf({ name, part, summary, cards: laid.cards.length, about, tone }, t, Math.min(width - 2 * PAD, WIDEST_WORDS));
  const height = Math.ceil(heading.height + laid.height + EDGE);
  const quiet = { paths: [], rings: [] };
  const bright = { paths: [], rings: [] };
  for (const line of laid.lines) {
    const drawn = lit.has(line) ? bright : quiet;
    drawn.paths.push(pathOf(line));
    drawn.rings.push(ringsOf(line, t, lit.has(line) ? t.accent : t.dim));
    yield* pausing(clock);
  }
  const parts = [];
  for (const one of laid.cards) {
    const card = { ...one, isLighted: lighted.has(one.id), change: changes?.get(one.id) ?? null, ...impactFor(one, impact) };
    const isPicked = card.id === selected;
    const drawn = drawnCard(card, icons, t, isPicked, direction);
    parts.push(card.isDimmed ? `<g opacity="${DIMMED}">${drawn}</g>` : `<g>${drawn}</g>`);
    yield* pausing(clock);
  }
  const { rules, grounds, labels } = bandParts(laid, t);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONTS}" role="img" data-chartroom="${escaped(mark)}">`,
    `<title>${escaped([name, about].filter(Boolean).join(": "))}</title>`,
    `<defs>${[...icons].map(([key, source]) => symbolOf(key, source)).join("")}</defs>`,
    box(0, 0, width, height, 12, colored("fill", t.chrome)),
    heading.rows,
    `<g transform="translate(${EDGE} ${round(heading.height)})">`,
    rules,
    ...grounds,
    strokes(quiet.paths, dim, LINE_WIDTH),
    strokes(bright.paths, t.accent, LIT_LINE_WIDTH),
    ...parts,
    ...quiet.rings,
    ...bright.rings,
    ...labels,
    "</g>",
    "</svg>",
    "",
  ].join("\n");
}

export const pictureOf = (shot) => straight(pictureSteps(shot));

export const pictureInSlices = (shot, pause, sliceMs) => inSlices(pictureSteps(shot, sliceMs), pause);

export const lineLooks = (t) => ({ lit: t.accent, litWidth: LIT_LINE_WIDTH, focused: thin(t.dim, quietAlpha(false, true)), busyFocused: thin(t.dim, quietAlpha(true, true)) });

function* liveSteps({ t, level, elk, direction, icons, numberOf }, sliceMs) {
  const clock = sliceClock(sliceMs);
  const laid = fromElk(level, { ...elk, direction }, { insideLabel: level.focus === null ? "Parts" : "Inside" });
  const [width, height] = [laid.width, laid.height].map((side) => Math.ceil(side + 2 * EDGE));
  const isBusy = laid.lines.length > BUSY_LINES;
  const numbers = new Map(level.lines.map((line, index) => [line.key, index]));
  const { rules, grounds, labels } = bandParts(laid, t);
  const paths = [];
  const rings = [];
  for (const line of laid.lines) {
    const number = numbers.get(line.key);
    paths.push(`<path data-line="${number}" d="${pathOf(line)}"/>`);
    rings.push(`<g data-line="${number}">${ringsOf(line, t, t.dim)}</g>`);
    yield* pausing(clock);
  }
  const cards = [];
  for (const card of laid.cards) {
    cards.push(`<g class="card" data-card="${numberOf(card)}" role="button" tabindex="-1" aria-label="${escaped(`${card.label}, ${kindOf(card).word}`)}">${drawnCard(card, icons, t, false, direction)}</g>`);
    yield* pausing(clock);
  }
  return [
    `<svg class="level${isBusy ? " busy" : ""}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group">`,
    `<g transform="translate(${EDGE} ${EDGE})">`,
    rules,
    ...grounds,
    `<g class="lines" fill="none" ${colored("stroke", thin(t.dim, quietAlpha(isBusy, false)))} stroke-width="${LINE_WIDTH}">${paths.join("")}</g>`,
    ...cards,
    `<g class="rings">${rings.join("")}</g>`,
    ...labels,
    "</g>",
    "</svg>",
  ].join("\n");
}

export const liveLevelOf = (shot) => straight(liveSteps(shot));

export const liveLevelInSlices = (shot, pause, sliceMs) => inSlices(liveSteps(shot, sliceMs), pause);
