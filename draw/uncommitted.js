import { constants } from "node:fs";
import { access, lstat } from "node:fs/promises";
import { join } from "node:path";
import { langOf } from "./extract.js";
import { git } from "./git.js";

export const GONE = "gone";
const MAX_OTHER_BYTES = 1024 * 1024;

// A line for each file git had not committed when the chart was drawn, "repo, hash, path" with tabs between, for CHANGED in find.js.
export async function uncommittedIn(repos) {
  const lines = await Promise.all(repos.filter((repo) => !repo.isPlain).map(async (repo) => {
    const top = await git(repo.dir, ["rev-parse", "--show-toplevel"]);
    const status = await git(repo.dir, ["-c", "status.renames=false", "status", "--porcelain", "-z", "--untracked-files=all", "--", "."], { env: { GIT_OPTIONAL_LOCKS: "0" } });
    if (!top.ok || !status.ok) return [];
    const paths = status.raw.split("\0").map((entry) => entry.slice(3)).filter((path) => path && !path.endsWith("/") && !path.includes("\n"));
    const kinds = await Promise.all(paths.map((path) => kindOf(join(top.out, path))));
    const there = paths.filter((_, index) => kinds[index] === "file");
    const hashed = there.length ? await git(top.out, ["hash-object", "--stdin-paths"], { input: `${there.join("\n")}\n` }) : { out: "" };
    const hashes = hashed.out.split("\n");
    return [
      ...there.map((path, index) => [repo.path, hashes[index], path]).filter(([, hash]) => hash),
      ...paths.filter((_, index) => kinds[index] === GONE).map((path) => [repo.path, GONE, path]),
    ];
  }));
  return lines.flat().map((line) => `${line.join("\t")}\n`).join("");
}

// One file git cannot open ends its list of hashes, so a link and a file that may not be read stay out.
async function kindOf(path) {
  const info = await lstat(path).catch(() => null);
  if (!info) return GONE;
  if (!info.isFile() || (info.size > MAX_OTHER_BYTES && !langOf(path))) return null;
  return access(path, constants.R_OK).then(() => "file", () => null);
}
