const goTo = (path, line) => ["-g", `${path}:${line}`];

const WINDOWED = new Map([["code", goTo], ["code-insiders", goTo], ["cursor", goTo], ["zed", (path, line) => [`${path}:${line}`]]]);

function programOf(editor) {
  const [, double, single, plain] = /^\s*(?:"([^"]+)"|'([^']+)'|((?:\\.|\S)+))/.exec(editor) ?? [];
  return (double ?? single ?? plain ?? "").split("/").at(-1);
}

export const opensWindow = (editor) => WINDOWED.has(programOf(editor));

export function editorFrom(output) {
  const [, visual = "", editor = ""] = /chartroom:visual\n([^]*?)chartroom:editor\n([^]*?)chartroom:end/.exec(output) ?? [];
  return visual.trim() || editor.trim() || "vi";
}

export function editorArgv({ editor, path, line = null }) {
  const atLine = WINDOWED.get(programOf(editor));
  const command = atLine ? editor.replace(/\s+(?:-w|--wait)(?=\s|$)/g, "") : editor;
  const target = !line ? [path] : atLine ? atLine(path, line) : [`+${line}`, path];
  return ["sh", "-c", `${command} "$@"`, programOf(editor), ...target];
}

export function placeFor({ on, folder, spaces, isBlockFocused }) {
  const active = spaces.find((one) => one.active);
  if (!on && !active?.machine) return { place: isBlockFocused ? "tab" : "right" };
  const there = spaces.filter((one) => (one.machine ?? null) === on);
  const space = there.find((one) => one.folder === folder) ?? there.find((one) => one.active) ?? there[0];
  return space ? { space: space.id } : null;
}
