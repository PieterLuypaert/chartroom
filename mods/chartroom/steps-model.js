import { cardsOn, levelOf } from "./level-model.js";

const MAX_STEPS = 50;

export const NO_STEPS = { back: [], ahead: [] };

const isSamePlace = (one, other) => one.focus === other.focus && one.selected === other.selected;

function elsewhere(list, here) {
  let end = list.length;
  while (end > 0 && isSamePlace(list[end - 1], here)) end -= 1;
  return list.slice(0, end);
}

export const stepBeside = (steps = NO_STEPS, by, here) => elsewhere(by < 0 ? steps.back : steps.ahead, here).at(-1) ?? null;

export function stepsAfter(steps = NO_STEPS, here, next) {
  return isSamePlace(here, next) ? steps : { back: [...steps.back, here].slice(-MAX_STEPS), ahead: [] };
}

export function stepsTaken({ back, ahead }, by, step, here) {
  const [from, to] = by < 0 ? [back, ahead] : [ahead, back];
  const further = from.slice(0, from.lastIndexOf(step));
  const behind = [...elsewhere(to, here), here];
  return by < 0 ? { back: further, ahead: behind } : { back: behind, ahead: further };
}

const cardOf = (chart, { focus, selected }) => (selected === null ? null : cardsOn(chart, focus)(selected));

const isOnChart = (chart, step) => (step.focus === null || chart.nodes.has(step.focus)) && (cardOf(chart, step)?.id ?? null) === step.selected;

const isAround = (chart, step) => cardOf(chart, step)?.isInside === false;

const asDrawn = (chart, step) =>
  (isAround(chart, step) && !levelOf(chart, step.focus).outside.some((card) => card.id === step.selected) ? { ...step, selected: null } : step);

export const levelsToCheck = (chart, { back, ahead } = NO_STEPS) =>
  new Set([...back, ...ahead].filter((step) => isOnChart(chart, step) && isAround(chart, step)).map((step) => step.focus));

export function stepsOn(chart, { back, ahead } = NO_STEPS) {
  const kept = (list) => list.filter((step) => isOnChart(chart, step)).map((step) => asDrawn(chart, step));
  return { back: kept(back), ahead: kept(ahead) };
}
