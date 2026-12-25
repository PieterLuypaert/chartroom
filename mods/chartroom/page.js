import { grouped } from "./find.js";
import { MONTHS } from "./home-model.js";
import { clean, escaped, FONTS, iconName, lineLooks, symbolOf } from "./picture.js";
import { inSlices, sliceClock, straight } from "./slices.js";
import { iconOf, kindOf, plural } from "./ui-kit.js";

const COLORS = ["chrome", "background", "raised", "selected", "hover", "border", "foreground", "muted", "dim", "accent", "solid", "solid_foreground"];
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const isOpenable = (chart, part) => (chart.children.get(part)?.length ?? 0) + (chart.filesOf.get(part)?.length ?? 0) > 0;

export function partsWithLevel(chart) {
  const parts = new Set([null]);
  for (const part of parts) for (const child of chart.children.get(part) ?? []) if (isOpenable(chart, child)) parts.add(child);
  for (const part of chart.nodes.keys()) if (isOpenable(chart, part)) parts.add(part);
  return [...parts];
}

export function pageWords(chart) {
  const levels = partsWithLevel(chart).length;
  const told = ["names", "paths", ...(chart.routes.length ? ["endpoints"] : [])].join(", ");
  return {
    ask: `Save the whole chart of ${chart.name} as a web page?`,
    detail: `In it: ${chart.files.size === 1 ? "the one file" : `all ${grouped(chart.files.size)} files`} on ${plural(levels, "level")}, with their ${told} and descriptions, and what uses what: the names they import, and the packages, programs and addresses they use. No other code, and no explanations or answers. Everyone you give the page can read all of it.`,
  };
}

export function cardNumbers() {
  const cards = new Map();
  const numberOf = (card) => {
    if (!cards.has(card.id)) cards.set(card.id, { number: cards.size, card });
    return cards.get(card.id).number;
  };
  return { cards, numberOf };
}

const useOf = (icon) => `<svg class="icon" aria-hidden="true"><use href="#${icon}"/></svg>`;

export function listedLevelOf(level, numberOf) {
  const rows = [...level.inside, ...level.outside].map((card) => `<button type="button" class="card" data-card="${numberOf(card)}">${useOf(iconName(iconOf(card)))}<b>${escaped(card.label)}</b><span>${escaped(card.summary || kindOf(card).word)}</span></button>`);
  return `<div class="level listed"><p>Too big to draw, so here are its cards.</p>\n${rows.join("\n")}</div>`;
}

export function dayOf(at) {
  const date = new Date(at ?? NaN);
  return Number.isFinite(date.getTime()) ? `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}` : "";
}

function countsOf(level) {
  const files = level.inside.filter((card) => card.kind === "file").length;
  const parts = level.inside.length - files;
  return [parts ? plural(parts, "part") : "", files ? plural(files, "file") : ""].filter(Boolean).join(" · ");
}

// A < in a script element could end it, whatever type it has.
const json = (value) => JSON.stringify(value, (_key, one) => (typeof one === "string" ? clean(one) : one)).replace(/</g, "\\u003c");

function levelData(chart, level, placeOf, numbers) {
  const part = level.focus === null ? null : chart.nodes.get(level.focus);
  const number = (id) => numbers.get(id).number;
  return {
    part: level.focus, name: part ? part.label || level.focus : chart.name, about: (part ?? chart).summary ?? "", counts: countsOf(level), trail: level.trail.map((step) => placeOf.get(step.part)),
    lines: level.lines.map((line) => [number(line.from), number(line.to), line.labels.join(" · ") || plural(line.weight, "link")]),
  };
}

function cardData(card, placeOf) {
  const data = { name: card.label, word: kindOf(card).word, icon: iconName(iconOf(card)), about: card.summary };
  if (card.isOpenable) data.opens = placeOf.get(card.part);
  if (card.kind === "file") Object.assign(data, { where: `${card.path} · ${plural(card.loc, "line")}`, routes: card.routes.map((route) => [route.m, route.p]) });
  return data;
}

function* dataSteps({ chart, levels, cards }, clock) {
  const placeOf = new Map(levels.map(({ level }, index) => [level.focus, index]));
  const pieces = { cards: [], levels: [] };
  const works = [...[...cards.values()].map(({ card }) => ["cards", () => cardData(card, placeOf)]), ...levels.map(({ level }) => ["levels", () => levelData(chart, level, placeOf, cards)])];
  for (const [kind, work] of works) {
    pieces[kind].push(json(work()));
    if (clock.isDue()) {
      yield;
      clock.restart();
    }
  }
  return `{"name":${json(chart.name)},\n"cards":[${pieces.cards.join(",\n")}],\n"levels":[${pieces.levels.join(",\n")}]}`;
}

function isDark(color) {
  const [, red, green, blue] = /^#(..)(..)(..)/.exec(color ?? "") ?? [];
  return blue !== undefined && 0.299 * parseInt(red, 16) + 0.587 * parseInt(green, 16) + 0.114 * parseInt(blue, 16) < 128;
}

function looksOf(t) {
  const { lit, litWidth, focused, busyFocused } = lineLooks(t);
  const colors = { ...Object.fromEntries(COLORS.map((name) => [name.replace("_", "-"), t[name]])), lit, focused, "busy-focused": busyFocused };
  const rules = Object.entries(colors).filter(([, color]) => HEX.test(color ?? "")).map(([name, color]) => `--${name}:${color}`);
  return `:root{color-scheme:${isDark(t.chrome) ? "dark" : "light"};${[...rules, `--lit-width:${litWidth}`, `--fonts:${FONTS}`].join(";")}}`;
}

const madeWords = (chart, savedAt) => [`The chart of ${chart.name}`, dayOf(chart.meta.generatedAt) && `drawn ${dayOf(chart.meta.generatedAt)}`, `saved ${dayOf(savedAt)}`].filter(Boolean).join(", ");

const zoomButton = (id, name, words) => `<button type="button" id="${id}" aria-label="${name}" title="${name}">${words}</button>`;

function* pageSteps({ t, chart, levels, cards, icons, view, style, savedAt, mark, nonce }, sliceMs) {
  const clock = sliceClock(sliceMs);
  const data = yield* dataSteps({ chart, levels, cards }, clock);
  const allowed = ["default-src 'none'", "img-src data:", `style-src 'nonce-${nonce}'`, `script-src 'nonce-${nonce}'`, "base-uri 'none'", "form-action 'none'"].join("; ");
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<meta name="chartroom" content="${escaped(mark)}">`,
    `<meta http-equiv="Content-Security-Policy" content="${allowed}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    `<title>${escaped(chart.name)}</title>`,
    '<link rel="icon" href="data:,">',
    `<style nonce="${nonce}">${looksOf(t)}\n${style}</style>`,
    "</head>",
    "<body>",
    `<svg width="0" height="0" class="symbols" aria-hidden="true"><defs>${[...icons].map(([name, source]) => symbolOf(name, source)).join("")}</defs></svg>`,
    '<header><button type="button" id="up" aria-label="Up a level" title="Up a level (Backspace)" hidden>‹</button><nav id="trail" aria-label="Where you are"></nav></header>',
    `<main id="stage" tabindex="-1"><div id="world">${levels[0].drawn}</div></main>`,
    `<div id="zoom" role="group" aria-label="Zoom">${zoomButton("zoom-out", "Zoom out (−)", "−")}${zoomButton("zoom-fit", "Fit the width or all of it (0)", "100%")}${zoomButton("zoom-in", "Zoom in (+)", "+")}</div>`,
    `<aside id="details" tabindex="0" aria-label="Details"><div id="told"><h1>${escaped(chart.name)}</h1><p>${escaped(chart.summary)}</p></div><p id="said" role="status"></p><noscript><p>Open this page in a browser with JavaScript to go through the chart.</p></noscript><footer>${escaped(madeWords(chart, savedAt))}</footer></aside>`,
    ...levels.slice(1).map(({ drawn }, index) => `<template data-level="${index + 1}">${drawn}</template>`),
    `<script type="application/json" id="chart">${data}</script>`,
    `<script type="module" nonce="${nonce}">\n${view}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

export const pageOf = (shot) => straight(pageSteps(shot));

export const pageInSlices = (shot, pause, sliceMs) => inSlices(pageSteps(shot, sliceMs), pause);
