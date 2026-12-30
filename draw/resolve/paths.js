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

export function namesIndex(files, moreOf = () => []) {
  const index = new Map();
  const words = new Set();
  for (const file of files) {
    for (const name of new Set([...(file.declares ?? []), ...moreOf(file)])) {
      push(index, `${file.lang}|${name}`, file.path);
      for (const word of name.split(/\.|::/)) words.add(word);
    }
  }
  return { index, words };
}

export function lookUp({ index, words }, file, name, scopes, separator, isExact = false) {
  const parts = name.split(/\.|::/);
  if (!words.has(parts[0])) return [];
  for (let end = parts.length; end > (isExact ? parts.length - 1 : 0); end -= 1) {
    const head = parts.slice(0, end).join(separator);
    for (const scope of scopes) {
      const found = index.get(`${file.lang}|${scope ? `${scope}${separator}${head}` : head}`);
      if (found) return found.filter((path) => path !== file.path);
    }
  }
  return [];
}

export const around = (entries, path) => entries.filter((entry) => !entry.dir || path.startsWith(`${entry.dir}/`)).sort((a, b) => b.dir.length - a.dir.length);

const TEST = /(^|[/_.-])(__tests__|tests?|specs?|e2e|conftest)([/_.-]|$)/i;
export const isTest = (file) => Boolean(file.tests?.length) || TEST.test(file.path);
