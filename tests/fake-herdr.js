import { mock } from "bun:test";

const atRest = {
  exec: () => new Promise(() => {}),
  focused: () => null,
  layout: () => null,
  panes: () => [],
  props: () => ({}),
  run: () => null,
  settings: () => ({}),
  spaces: () => [],
};

export const herdr = { ...atRest };

export const resetHerdr = () => Object.assign(herdr, atRest);

mock.module("herdr", () => Object.fromEntries(Object.keys(atRest).map((name) => [name, (...args) => herdr[name](...args)])));
