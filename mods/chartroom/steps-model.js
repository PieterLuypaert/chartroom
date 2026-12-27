import { cardIdOn } from "./level-model.js";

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

export function stepsTaken(steps, by, here) {
  const [back, ahead] = [elsewhere(steps.back, here), elsewhere(steps.ahead, here)];
  return by < 0 ? { back: back.slice(0, -1), ahead: [...ahead, here] } : { back: [...back, here], ahead: ahead.slice(0, -1) };
}

const isOnChart = (chart, { focus, selected }) =>
  (focus === null || chart.nodes.has(focus)) && (selected === null || cardIdOn(chart, focus, selected) === selected);

export function stepsOn(chart, steps = NO_STEPS, here) {
  const kept = (list) => {
    const near = [here];
    for (const step of [...list].reverse()) if (isOnChart(chart, step) && !isSamePlace(step, near.at(-1))) near.push(step);
    return near.slice(1).reverse();
  };
  return { back: kept(steps.back), ahead: kept(steps.ahead) };
}
