export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
// Counting the lines before each match instead is quadratic in a big file's size.
export function lineFinder(text) {
  let starts = null;
  return (index) => {
    if (!starts) {
      starts = [0];
      for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
    }
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle] <= index) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };
}
export const all = (pattern, text) => [...text.matchAll(pattern)];

export const joinUrl = (...parts) => `/${parts.join("/").split("/").filter(Boolean).join("/")}`;

// A file can make a router of one name more than once, such as in each of its tests. Each is its own, from where it is made on, or only up to the end of the function it is given to (until).
export function madeIn(found) {
  const made = found.map((one, at) => {
    const before = found.slice(0, at).filter(({ name }) => name === one.name).length;
    return { ...one, id: before ? `${one.name} ${before + 1}` : one.name };
  });
  const idAt = (name, index) => (made.findLast((one) => one.name === name && one.at <= index && !(one.until <= index)) ?? made.find((one) => one.name === name && !one.until))?.id;
  return { made, idAt };
}

export function methodsIn(options, otherwise) {
  const listed = /\bmethods\s*[:=]\s*(?:[[{(]([^\]})]*)|(['"]\w+['"]))/.exec(options)?.slice(1).join("") ?? "";
  const methods = all(/['"](\w+)['"]/g, listed).map((m) => m[1].toUpperCase());
  return methods.length ? [...new Set(methods)] : [otherwise];
}

export function urlOf(raw) {
  let url = raw.replace(/\$\{[^}]*\}|\{[^}]*\}/g, ":p").replace(/[?#].*$/, "").trim();
  let host = null;
  const absolute = /^(?:https?:)?\/\/([^/]*)(.*)$/.exec(url);
  if (absolute) {
    const name = absolute[1].split(":")[0].toLowerCase();
    host = name || null;
    url = absolute[2] || "/";
  }
  if (url.startsWith(":p/")) url = url.slice(2);
  if (!url.startsWith("/")) return host ? { host, path: "/" } : null;
  // A variable right after a name is a query more often than a part of it.
  return { host, path: url.replace(/(\/[^/:][^/]*?)(?::p)+$/, "$1").replace(/\/+$/, "") || "/" };
}

const NAME = /(?<![\w.:$])[A-Z]\w*(?:(?:\.|::)[A-Z]\w*)*/g;
export function namesWritten(text, pattern = NAME) {
  const names = new Set();
  for (const line of text.split("\n")) {
    if (/^\s*(?:\/\/|\/?\*|#|(?:global\s+)?using\s+(?:static\s+)?[\w.]+\s*[;=]|namespace\s|import\s|@testable\s)/.test(line)) continue;
    const code = line.replace(/(?:^|\s)\/\/.*$/, "");
    for (const m of code.matchAll(pattern)) names.add(m[0]);
  }
  return [...names];
}
