import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readChart } from "../mods/chartroom/model.js";
import "./fake-herdr.js";

const { CHANGED, changedFrom, comparedRepos } = await import("../mods/chartroom/find.js");

const work = realpathSync(mkdtempSync(join(tmpdir(), "chartroom-behind-")));
const fakeClaude = join(work, "claude");
writeFileSync(fakeClaude, `#!/bin/sh\nexec bun ${join(import.meta.dir, "fake-claude.js")} "$@"\n`);
chmodSync(fakeClaude, 0o755);
afterAll(() => rmSync(work, { recursive: true, force: true }));

const who = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
const old = "202001010000";
let count = 0;

function project({ isCommitted = true, inside = "" } = {}) {
  const top = join(work, `harbour-${count++}`);
  const root = join(top, inside);
  const run = (command, args, env = {}) => Bun.spawnSync([command, ...args], { env: { ...process.env, ...who, ...env } });
  const git = (...args) => run("git", ["-C", top, ...args]).stdout.toString().trim();
  const at = (path) => join(root, path);
  const write = (path, text, when = null) => {
    mkdirSync(join(at(path), ".."), { recursive: true });
    writeFileSync(at(path), text);
    run("touch", ["-t", when ?? "203001010000", at(path)]);
  };
  const commit = () => (git("add", "."), git("commit", "-q", "-m", "work"));
  mkdirSync(root, { recursive: true });
  git("init", "-q", "-b", "main");
  for (const path of ["api/orders.ts", "api/list.ts", "web/page.ts"]) write(path, `export const at = "${path}";\n`, old);
  if (isCommitted) commit();
  const draw = (writes = {}) => {
    const done = run("bun", [join(import.meta.dir, "..", "draw", "draw.js"), root], { CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: join(work, "claude.log"), FAKE_CLAUDE_WRITES: JSON.stringify(Object.fromEntries(Object.entries(writes).map(([path, text]) => [at(path), text]))) });
    expect(done.exitCode).toBe(0);
  };
  const behind = () => {
    const file = join(root, ".chartroom", "chart.json");
    const chart = readChart(readFileSync(file, "utf8"));
    return changedFrom(run("sh", ["-c", CHANGED, "changed", root, file, ...comparedRepos(chart)]).stdout.toString(), chart);
  };
  return { at, write, git, commit, draw, behind, rename: (from, to) => renameSync(at(from), at(to)), remove: (path) => rmSync(at(path)) };
}
const NOTHING = { commits: 0, files: 0 };
const files = (count) => ({ commits: 0, files: count });

describe("a chart counts as behind the code", () => {
  test("for a file changed and one added while it was drawn", () => {
    const one = project();
    one.draw({ "api/orders.ts": "export const at = 1;\n", "jobs/mail.ts": "export const mail = 1;\n" });
    expect(one.behind()).toEqual(files(2));
  });

  const started = (more) => {
    const one = project(more);
    one.write("api/orders.ts", "export const edited = 1;\n", old);
    one.write("jobs/mail.ts", "export const mail = 1;\n", old);
    one.write("jobs/a sort é.ts", "export const sort = 1;\n", old);
    one.write("notes.md", "to do\n", old);
    one.draw();
    expect(one.behind()).toEqual(NOTHING);
    return one;
  };

  test("for work it was drawn with that was not committed, once that is deleted, renamed, undone or put away", () => {
    const ways = [
      [(one) => one.remove("jobs/mail.ts"), 1],
      [(one) => one.remove("jobs/a sort é.ts"), 1],
      [(one) => one.rename("jobs/mail.ts", "jobs/post.ts"), 2],
      [(one) => one.git("checkout", "-q", "--", "api/orders.ts"), 1],
      [(one) => one.git("stash", "-q", "--include-untracked"), 3],
    ];
    for (const [change, count] of ways) {
      const one = started();
      change(one);
      expect(one.behind()).toEqual(files(count));
    }
  });

  const added = {
    "a folder moved in with its dates": (one) => {
      const from = join(work, `from-${count++}`);
      mkdirSync(from);
      for (const name of ["pay.ts", "bill.ts"]) {
        writeFileSync(join(from, name), "export const pay = 1;\n");
        Bun.spawnSync(["touch", "-t", old, join(from, name)]);
      }
      renameSync(from, one.at("billing"));
      return 2;
    },
    "a committed file replaced by an older copy": (one) => {
      one.write("api/orders.ts", "export const before = 1;\n", old);
      return 1;
    },
    "a file it was drawn with that was not committed, replaced by an older copy": (one) => {
      one.write("jobs/mail.ts", "export const before = 1;\n", old);
      return 1;
    },
    "a file whose name got other capitals": (one) => {
      one.git("mv", "web/page.ts", "web/Page.ts");
      return 2;
    },
    "a file saved in the second its code was read": (one) => {
      writeFileSync(one.at("api/list.ts"), "export const saved = 1;\n");
      const { mtime } = statSync(one.at(".chartroom/uncommitted"));
      utimesSync(one.at("api/list.ts"), mtime, mtime);
      return 1;
    },
  };
  for (const [what, change] of Object.entries(added)) {
    test(`for ${what}, though its date is not newer`, () => {
      const one = started();
      const count = change(one);
      expect(one.behind()).toEqual(files(count));
      one.draw();
      expect(one.behind()).toEqual(NOTHING);
    });
  }

  test("by dates alone when it was drawn before what was not committed was kept in full", () => {
    const one = started();
    const list = one.at(".chartroom/uncommitted");
    const { mtime } = statSync(list);
    writeFileSync(list, readFileSync(list, "utf8").replace("*\n", ""));
    utimesSync(list, mtime, mtime);
    symlinkSync("nowhere", one.at("api/link.ts"));
    Bun.spawnSync(["touch", "-h", "-t", old, one.at("api/link.ts")]);
    one.write("api/late.ts", "export const late = 1;\n", old);
    expect(one.behind()).toEqual(NOTHING);
    one.write("api/late.ts", "export const late = 1;\n");
    expect(one.behind()).toEqual(files(1));
  });

  test("beside a link and a file it may not read, which git cannot compare", () => {
    const one = project();
    one.write("api/a shut.ts", "export {};\n", old);
    chmodSync(one.at("api/a shut.ts"), 0o000);
    symlinkSync("nowhere", one.at("api/b link.ts"));
    one.write("jobs/mail.ts", "export const mail = 1;\n", old);
    one.draw();
    expect(one.behind()).toEqual(NOTHING);
    one.remove("jobs/mail.ts");
    expect(one.behind()).toEqual(files(1));
  });

  test("in a folder inside a repository too", () => {
    const one = started({ inside: "apps/shop" });
    one.remove("jobs/mail.ts");
    one.git("checkout", "-q", "--", "apps/shop/api/orders.ts");
    expect(one.behind()).toEqual(files(2));
  });

  test("for a file that was deleted when it was drawn and is put back", () => {
    const one = project();
    one.remove("api/list.ts");
    one.draw();
    expect(one.behind()).toEqual(NOTHING);
    one.git("checkout", "-q", "--", "api/list.ts");
    expect(one.behind()).toEqual(files(1));
  });

  test("by no more than a commit once its own work is committed, and by nothing once it is taken out of the stash again", () => {
    const one = started();
    one.git("stash", "-q", "--include-untracked");
    one.git("stash", "pop", "-q");
    for (const path of ["api/orders.ts", "jobs/mail.ts", "jobs/a sort é.ts", "notes.md"]) one.write(path, readFileSync(one.at(path), "utf8"));
    expect(one.behind()).toEqual(NOTHING);
    one.commit();
    expect(one.behind()).toEqual({ commits: 1, files: 0 });
    one.write("api/orders.ts", "export const edited = 2;\n", old);
    one.commit();
    expect(one.behind()).toEqual({ commits: 2, files: 0 });
  });
});

describe("a chart drawn before the first commit", () => {
  test("is behind once the code differs, not by the commit of what it was drawn from", () => {
    const one = project({ isCommitted: false });
    one.draw();
    expect(one.behind()).toEqual(NOTHING);
    one.commit();
    expect(one.behind()).toEqual(NOTHING);
    one.write("api/orders.ts", "export const at = 2;\n");
    expect(one.behind()).toEqual({ commits: 1, files: 1 });
    one.commit();
    expect(one.behind()).toEqual({ commits: 2, files: 1 });
  });

  test("is behind by a file that is deleted or changed before there is any commit", () => {
    const one = project({ isCommitted: false });
    one.draw();
    one.remove("api/list.ts");
    one.write("api/orders.ts", "export const at = 2;\n");
    expect(one.behind()).toEqual(files(2));
  });
});

describe("a chart of a folder with repositories in it, or without git", () => {
  const folderWith = ({ repos = [], files = [] }) => {
    const root = join(work, `sea-${count++}`);
    const run = (command, args, env = {}) => Bun.spawnSync([command, ...args], { env: { ...process.env, ...who, ...env } });
    const write = (path) => {
      mkdirSync(join(root, path, ".."), { recursive: true });
      writeFileSync(join(root, path), `export const at = "${path}";\n`);
      run("touch", ["-t", old, join(root, path)]);
    };
    const init = (repo) => run("git", ["-C", join(root, repo), "init", "-q", "-b", "main"]);
    const commit = (repo) => (run("git", ["-C", join(root, repo), "add", "."]), run("git", ["-C", join(root, repo), "commit", "-q", "-m", "work"]));
    const add = (repo) => (write(`${repo}/src/pay.ts`), init(repo), commit(repo));
    for (const path of files) write(path);
    for (const repo of repos) add(repo);
    const draw = (env = {}) => expect(run("bun", [join(import.meta.dir, "..", "draw", "draw.js"), root], { CHARTROOM_CLAUDE: fakeClaude, FAKE_CLAUDE_LOG: join(work, "claude.log"), ...env }).exitCode).toBe(0);
    const behind = (env = {}) => {
      const file = join(root, ".chartroom", "chart.json");
      const chart = readChart(readFileSync(file, "utf8"));
      const { stdout, stderr } = run("sh", ["-c", CHANGED, "changed", root, file, ...comparedRepos(chart)], env);
      expect(stderr.toString()).toBe("");
      return changedFrom(stdout.toString(), chart);
    };
    draw();
    expect(behind()).toEqual(NOTHING);
    return { root, write, init, commit, add, draw, behind };
  };

  for (const [where, repo] of [["beside the others", "billing"], ["in a folder beside them", "apps/billing"], ["in a hidden folder", ".tools"]]) {
    test(`is behind once a repository is added ${where}, until it is drawn with it`, () => {
      const one = folderWith({ repos: ["api", "web"] });
      one.add(repo);
      expect(one.behind()).toEqual({ commits: 1, files: 0 });
      one.write(`${repo}/src/late.ts`);
      expect(one.behind()).toEqual({ commits: 1, files: 1 });
      one.draw();
      expect(one.behind()).toEqual(NOTHING);
    });
  }

  test("is not behind by a repository a drawing does not read", () => {
    const one = folderWith({ repos: ["api", "web"], files: ["notes/deep/er/a.ts"] });
    for (const repo of ["node_modules/billing", "vendor", "api/inner", "notes/deep/er"]) one.add(repo);
    mkdirSync(join(one.root, "empty"));
    one.init("empty");
    symlinkSync(join(one.root, "api"), join(one.root, "linked"));
    expect(one.behind()).toEqual(NOTHING);
  });

  test("is behind once a project without git gets it, or a repository in it", () => {
    const files = ["src/orders.ts", "src/list.ts"];
    const one = folderWith({ files });
    one.init(".");
    expect(one.behind()).toEqual({ commits: 0, files: 2 });
    one.commit(".");
    expect(one.behind()).toEqual({ commits: 1, files: 0 });
    one.draw();
    expect(one.behind()).toEqual(NOTHING);
    const other = folderWith({ files });
    other.add("billing");
    expect(other.behind()).toEqual({ commits: 1, files: 0 });
  });

  test("is not behind by the home folder being a repository, which a drawing leaves alone", () => {
    const one = folderWith({ files: ["src/orders.ts"] });
    one.init("..");
    try {
      expect(one.behind({ HOME: work })).toEqual(NOTHING);
      expect(one.behind()).not.toEqual(NOTHING);
    } finally {
      rmSync(join(work, ".git"), { recursive: true });
    }
  });
});
