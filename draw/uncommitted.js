import { constants } from "node:fs";
import { access, lstat } from "node:fs/promises";
import { join } from "node:path";
import { langOf } from "./extract.js";
import { git } from "./git.js";

export const GONE = "gone";
const FILE = "file";
const UNREAD = "unread";
const EVERY_PATH = "*\n";
const NOT_CODE = "~";
const MAX_OTHER_BYTES = 1024 * 1024;

// A line for each path git had not committed when the chart was drawn, "repo, hash, path" with tabs between, for CHANGED in find.js.
// The first line says that every such path is in it, as older lists left out what has no hash.
export async function uncommittedIn(repos) {
  const lines = await Promise.all(repos.filter((repo) => !repo.isPlain).map(async (repo) => {
    const top = await git(repo.dir, ["rev-parse", "--show-toplevel"]);
    const status = await git(repo.dir, ["-c", "status.renames=false", "status", "--porcelain", "-z", "--untracked-files=all", "--", "."], { env: { GIT_OPTIONAL_LOCKS: "0" } });
    if (!top.ok || !status.ok) return [];
    const paths = status.raw.split("\0").map((entry) => entry.slice(3)).filter((path) => path && !path.endsWith("/") && !path.includes("\n"));
    const kinds = await Promise.all(paths.map((path) => kindOf(join(top.out, path))));
    const there = paths.filter((_, index) => kinds[index] === FILE);
    const hashed = there.length ? await git(top.out, ["hash-object", "--stdin-paths"], { input: `${there.join("\n")}\n` }) : { out: "" };
    const hashes = hashed.out.split("\n");
    return [
      ...there.map((path, index) => [repo.path, hashes[index] ? `${langOf(path) ? "" : NOT_CODE}${hashes[index]}` : UNREAD, path]),
      ...paths.map((path, index) => [repo.path, kinds[index], path]).filter(([, kind]) => kind !== FILE),
    ];
  }));
  return EVERY_PATH + lines.flat().map((line) => `${line.join("\t")}\n`).join("");
}

// One file git cannot open ends its list of hashes, so a link and a file that may not be read stay out.
async function kindOf(path) {
  const info = await lstat(path).catch(() => null);
  if (!info) return GONE;
  if (!info.isFile() || (info.size > MAX_OTHER_BYTES && !langOf(path))) return UNREAD;
  return access(path, constants.R_OK).then(() => FILE, () => UNREAD);
}
