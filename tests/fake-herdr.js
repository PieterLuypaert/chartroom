import { mock } from "bun:test";

const atRest = {
  appHome: () => "/app",
  exec: () => new Promise(() => {}),
  focused: () => null,
  home: () => "/home",
  layout: () => null,
  nextCommand: () => new Promise(() => {}),
  notify: () => null,
  pickFolder: async () => null,
  playSound: () => null,
  readTextFile: async () => null,
  panes: () => [],
  props: () => ({}),
  run: () => null,
  setShared: () => null,
  settings: () => ({}),
  shared: () => null,
  spaces: () => [],
  theme: () => ({}),
  watchFolder: () => new Promise(() => {}),
  window: () => null,
  writeTextFile: async () => null,
};

export const herdr = { ...atRest };

export const resetHerdr = () => Object.assign(herdr, atRest);

mock.module("herdr", () => Object.fromEntries(Object.keys(atRest).map((name) => [name, (...args) => herdr[name](...args)])));
