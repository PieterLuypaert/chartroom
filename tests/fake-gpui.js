import { mock } from "bun:test";

const recorder = (kind, width) => {
  const commands = [];
  const builder = new Proxy({}, {
    get: (_target, name) => (...args) => {
      if (name === "build") return { kind, commands, ...(width && { width }) };
      commands.push([name, ...args]);
      return builder;
    },
  });
  return builder;
};

export function element(kind, ...made) {
  const seen = { kind, made, calls: [], kids: [] };
  const self = new Proxy(seen, {
    get(_target, name) {
      if (name in seen) return seen[name];
      if (name === "when") return (isSo, change) => (isSo ? change(self) : self);
      if (name === "child" || name === "content") return (one) => (seen.kids.push(one), self);
      if (name === "children") return (all) => (seen.kids.push(...all), self);
      return (...args) => (seen.calls.push([name, ...args]), self);
    },
  });
  return self;
}

export const allIn = (root) => [root, ...root.kids.flatMap((one) => (typeof one === "string" ? [] : allIn(one)))];
export const wordsIn = (root) => root.kids.flatMap((one) => (typeof one === "string" ? [one] : wordsIn(one)));
export const called = (one, name) => one.calls.filter(([call]) => call === name).map(([, ...args]) => args);
export const withId = (root, id) => allIn(root).find((one) => called(one, "id")[0]?.[0] === id);
export const click = (root, id, cx) => called(withId(root, id), "on_click")[0][0]({}, cx);

const maker = (kind) => (...made) => element(kind, ...made);
const component = (kind) => ({ new: maker(kind), vertical: maker(kind), markdown: maker(kind) });

mock.module("gpui-kit", () => ({
  View: class {},
  Background: { linear_gradient: (...args) => args },
  PathBuilder: { stroke: (width) => recorder("stroke", width), fill: () => recorder("fill") },
  div: maker("div"),
  image: maker("image"),
  svg: maker("svg"),
}));
const COMPONENTS = ["Input", "InputState", "Popup", "Scrollbar", "ScrollHandle", "Textarea", "TextareaState", "TextView", "VirtualListScrollHandle"];
const MAKERS = ["h_flex", "v_flex", "v_virtual_list"];
mock.module("gpui-base", () => Object.fromEntries([...COMPONENTS.map((name) => [name, component(name)]), ...MAKERS.map((name) => [name, maker(name)])]));

export function nested(Class, props) {
  const view = new Class();
  view.init(props);
  return { kind: "view", calls: [], view, get kids() { return [view.render()]; }, set_props: (next) => view.update(next) };
}
