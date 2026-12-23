import { mock } from "bun:test";

const atRest = {
  appHome: () => "/app",
  exec: () => new Promise(() => {}),
  focused: () => null,
  home: () => "/home",
  layout: () => null,
  notify: () => null,
  panes: () => [],
  props: () => ({}),
  run: () => null,
  settings: () => ({}),
  spaces: () => [],
  watchFolder: () => new Promise(() => {}),
};

export const herdr = { ...atRest };

export const resetHerdr = () => Object.assign(herdr, atRest);

mock.module("herdr", () => Object.fromEntries(Object.keys(atRest).map((name) => [name, (...args) => herdr[name](...args)])));
