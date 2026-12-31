// In place: copying the list for each value is quadratic in a big project's size.
export const push = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
};

export const dirOf = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
export const joinPath = (...parts) => normalize(parts.filter(Boolean).join("/"));

function normalize(path) {
  const out = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

const foldersShared = (a, b) => {
  const others = dirOf(b).split("/");
  const at = dirOf(a).split("/").findIndex((part, i) => part !== others[i]);
  return at < 0 ? Infinity : at;
};

// Of the files that declare a name: those of the same project or app, where it can be in parts, else those of a project it uses, else the nearest.
export function nearest(found, path, { groupOf = () => null, usedBy = () => null } = {}) {
  const group = groupOf(path);
  if (group === null && found.includes(path)) return [];
  if (group !== null) {
    const own = found.filter((one) => groupOf(one) === group);
    if (own.length) return own.filter((one) => one !== path);
    const used = usedBy(group);
    const inUse = used ? found.filter((one) => used.has(groupOf(one))) : [];
    if (inUse.length) return inUse;
  }
  if (found.length < 2) return found;
  const shared = found.map((one) => foldersShared(one, path));
  const most = shared.reduce((a, b) => Math.max(a, b));
  const near = found.filter((_one, at) => shared[at] === most);
  if (group === null) return near;
  const groups = new Set(near.map(groupOf));
  return found.filter((one) => groups.has(groupOf(one)));
}

export function namesIndex(files, moreOf = () => [], spacesOf = (file) => [file.lang], groupsOf = () => undefined) {
  const index = new Map();
  const words = new Set();
  for (const file of files) {
    for (const name of new Set([...(file.declares ?? []), ...moreOf(file)])) {
      for (const space of spacesOf(file)) push(index, `${space}|${name}`, file.path);
      for (const word of name.split(/\.|::/)) words.add(word);
    }
  }
  return { index, words, spacesOf, groupsOf };
}

export function lookUp({ index, words, spacesOf, groupsOf }, file, name, scopes, separator, isExact = false) {
  const parts = name.split(/\.|::/);
  if (!words.has(parts[0])) return [];
  for (let end = parts.length; end > (isExact ? parts.length - 1 : 0); end -= 1) {
    const head = parts.slice(0, end).join(separator);
    for (const space of spacesOf(file)) {
      for (const scope of scopes) {
        const found = index.get(`${space}|${scope ? `${scope}${separator}${head}` : head}`);
        if (found) return nearest(found, file.path, groupsOf(file));
      }
    }
  }
  return [];
}

export const around = (entries, path) => entries.filter((entry) => !entry.dir || path.startsWith(`${entry.dir}/`)).sort((a, b) => b.dir.length - a.dir.length);

const TEST = /(^|[/_.-])(__tests__|tests?|specs?|e2e|conftest)([/_.-]|$)/i;
export const isTestPath = (path) => TEST.test(path);
export const isTest = (file) => Boolean(file.tests?.length) || isTestPath(file.path);
