import { push } from "./paths.js";

export function phpClasses(files) {
  const classes = new Map();
  for (const file of files) if (file.lang === "php") for (const name of file.declares ?? []) push(classes, name.toLowerCase(), file.path);
  return classes;
}

// PHP looks a class up in the file's own namespace alone, unless a use names its first part. A name brought in whole is its import's.
export function phpName(file, name, classes) {
  const [first, ...rest] = name.split("\\");
  const used = file.uses?.get(first);
  if (used && !rest.length) return [];
  const full = first === "" ? rest.join("\\") : [used ?? file.namespace, used ? null : first, ...rest].filter(Boolean).join("\\");
  return (classes.get(full.toLowerCase()) ?? []).filter((path) => path !== file.path);
}
