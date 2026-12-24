const EMPTY = Bun.hash("").toString(16);

const hashesIn = (files) => Object.fromEntries(Object.entries(files ?? {}).map(([path, file]) => [path, file.hash]));

export const hashesOf = (files) => Object.fromEntries(files.map((file) => [file.path, file.hash]));

// States of 1.4.0 and older do not say what was drawn; once finished, they hold what they described.
export function drawnBefore(state) {
  if (!state || state.drawn !== undefined) return state?.drawn ?? null;
  return state.isPartial ? null : hashesIn(state.files);
}

export function changesSince(drawn, files, { nameOf, ownersOf }) {
  if (!drawn) return [];
  const before = new Map(Object.entries(drawn));
  const now = new Set(files.map((file) => file.path));
  const gone = new Set([...before.keys()].filter((path) => !now.has(path)));
  const goneWith = Map.groupBy(gone, (path) => before.get(path));
  const changes = [];
  for (const { path, hash } of files) {
    if (before.get(path) === hash) continue;
    const from = before.has(path) || hash === EMPTY ? null : goneWith.get(hash)?.shift();
    if (from) {
      gone.delete(from);
      changes.push({ p: path, c: "moved", from });
    } else changes.push({ p: path, c: before.has(path) ? "changed" : "new" });
  }
  const owners = ownersOf([...gone]);
  return [...changes, ...[...gone].map((path) => ({ p: path, c: "gone", name: nameOf(path), n: owners.get(path) ?? null }))];
}
