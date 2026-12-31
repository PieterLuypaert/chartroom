// Bun writes the lines of code around an error first, then the error, its fields, where it was, and its own version.
// A drawing goes on without a file it leaves out, so that is never why it ended.
const LOG_END = `/^chartroom: .* was left out[:,] / { next } /^Bun v[0-9]/ { isCrash = 1; next } /^[0-9]+ [|] / || /^ *\\^$/ || /^ +[A-Za-z]+: / || /^ +at / || /^ *$/ { next } { line[++n] = $0 }
END { if (isCrash) sub(/^error: /, "", line[n]); for (i = isCrash ? n : n - 3; i <= n; i++) if (i > 0) print line[i] }`;

const FUNCTIONS = [
  'up() { f=${1%/}; while [ -n "$f" ] && [ "$f" != "$HOME" ]; do if eval "$2"; then printf "%s" "$f"; return 0; fi; f=${f%/*}; done; return 1; };',
  'charted() { up "$1" \'[ -f "$f/.chartroom/chart.json" ]\'; };',
  'nearest() { start=${1%/}; top=$(git -C "$1" rev-parse --show-toplevel 2>/dev/null); up "$1" \'[ -f "$f/.chartroom/chart.json" ] || { [ -d "$f/.chartroom" ] && { [ "$f" = "$start" ] || [ "$f" = "$top" ]; }; }\'; };',
  'drawing() { p=$(cat "$1/pid" 2>/dev/null) && kill -0 "$p" 2>/dev/null && ps -p "$p" -o command= 2>/dev/null | grep -q "draw/draw.js"; };',
  `last() { if [ -f "$1" ]; then awk '${LOG_END}' "$1" | tr "\\n" " " | cut -c 1-400 | tr -d "\\n"; fi; };`,
  'asking() { r=; [ -f "$1" ] && r=$(tr -d "\\n" < "$1") && case "$r" in (*\\"status\\":\\"asking\\"*) ;; (*) false ;; esac; };',
  'answering() { asking "$1" && p=$(printf "%s\\n" "$r" | sed -n "s/.*\\"pid\\":\\([0-9][0-9]*\\).*/\\1/p") && [ -n "$p" ] && ps -p "$p" -o command= 2>/dev/null | grep -q "draw/ask.js"; };',
  'answer() { if answering "$1"; then printf "running "; fi; [ -z "$r" ] || printf "%s\\n" "$r"; };',
  'stamp() { stat -c "%s:%Y" "$1" 2>/dev/null || stat -f "%z:%m" "$1"; };',
].join(" ");

// A program run through Herdr hands back at most 8 MiB.
const MIB = 1024 * 1024;
const PART_MIB = 7;
export const INLINE_BYTES = PART_MIB * MIB;

// GNU cut ends its output with a newline, BSD cut does not.
export const FIND_MAP = `${FUNCTIONS} d=$(nearest "$1") || exit 3; c="$d/.chartroom"; printf "%s\\n" "$d";
if drawing "$c"; then echo running; else echo idle; fi;
if [ -f "$c/progress.json" ]; then tr -d "\\n" < "$c/progress.json"; fi; printf "\\n";
drawing "$c" || last "$c/draw.log"; printf "\\n";
if [ -f "$c/chart.json" ]; then s=$(stamp "$c/chart.json"); echo "chartroom $s"; [ "\${s%%:*}" -gt ${INLINE_BYTES} ] || exec cat "$c/chart.json"; else echo none; fi`;

export const SAME_ROOT = 'root() { t=$(git -C "$1" rev-parse --show-toplevel 2>/dev/null) && [ "$t" != "${HOME%/}" ] || t=$1; printf "%s\\n" "$t"; }; [ "$(root "$1")" = "$(root "$2")" ]';

export const READ_PART = `${FUNCTIONS} f="$1/.chartroom/chart.json"; stamp "$f" && dd if="$f" bs=${MIB} skip="$2" count="$3" 2>/dev/null`;

export async function chartInParts(run, folder, stamp, size) {
  const parts = [];
  for (let skip = 0; skip * MIB < size; skip += PART_MIB) {
    const out = await run(["sh", "-c", READ_PART, "read", folder, String(skip), String(PART_MIB)]);
    const newline = out.indexOf("\n");
    if (out.slice(0, newline) !== stamp) return null;
    parts.push(out.slice(newline + 1));
  }
  const text = parts.join("");
  if (text.length !== size) throw new Error("the chart is too big to read as it was written: update it, and it is written so it can be");
  return text;
}

// Apps opened from the Finder or the Dock miss what a shell's own files set.
export const FIND_EDITOR = `[ -f "$1" ] || exit 3;
"\${SHELL:-/bin/sh}" -ilc "echo chartroom:visual; printenv VISUAL; echo chartroom:editor; printenv EDITOR; echo chartroom:end" </dev/null 2>/dev/null; exit 0`;

export const FREE_PICTURE = `may() { [ ! -e "$1" ] && [ ! -L "$1" ]; };
n=1; while [ $n -le 99 ]; do p=$1; [ $n -gt 1 ] && p="$1-$n";
  if may "$p.svg" || head -c 2000 "$p.svg" 2>/dev/null | grep -qF "$2"; then
    if may "$p.png" || sips -g model "$p.png" 2>/dev/null | grep -qF "$2"; then printf %s "$p"; exit 0; fi; fi;
  n=$((n + 1)); done; exit 1`;

export const MAKE_PARTS_FOLDER = 'mktemp -d "${TMPDIR:-/tmp}/chartroom.XXXXXX"';

export const DROP_PARTS = 'rm -f "$1"/[0-9]*.html && rmdir "$1"';

export const PUT_PAGE = `own() { [ -f "$1" ] && [ ! -L "$1" ] && head -c 2000 "$1" 2>/dev/null | grep -qF "$2"; };
new="$(dirname "$2")/.chartroom-$$.html"; trap 'rm -f "$new"' EXIT;
cat "$1"/[0-9]*.html > "$new" || exit 1;
n=1; while [ $n -le 99 ]; do p=$2; [ $n -gt 1 ] && p="$2-$n"; p="$p.html";
  if { [ ! -e "$p" ] && [ ! -L "$p" ]; } || own "$p" "$3"; then mv -f "$new" "$p" && printf %s "$p" && exit 0; exit 1; fi;
  n=$((n + 1)); done; echo "$(basename "$2").html is taken there" >&2; exit 1`;

// macOS' own SVG reader draws semibold only for one named font.
export const MAKE_PNG = `command -v sips >/dev/null 2>&1 || exit 3;
d=$(mktemp -d) || exit 1; trap 'rm -rf "$d"' EXIT;
LC_ALL=C sed -e 's/font-family="[^"]*sans-serif"/font-family="Helvetica Neue"/' -e 's/font-family="[^"]*monospace"/font-family="Menlo"/g' "$1.svg" > "$d/chart.svg" &&
sips -s format png -s make Chartroom -s model "$3" -Z "$2" "$d/chart.svg" --out "$d/chart.png" >/dev/null &&
[ -s "$d/chart.png" ] && mv -f "$d/chart.png" "$1.png"`;

export const SHOW_FILE = `[ -e "$1" ] || exit 1; if [ "$(uname)" = Darwin ]; then open -R "$1"; else xdg-open "$(dirname "$1")"; fi`;

export const FIND_CHARTS = `${FUNCTIONS} for d in "$@"; do printf "%s\\t%s\\n" "$d" "$(charted "$d")"; done`;

const ABOUT_BYTES = 8000;
export const FIND_HOME = `${FUNCTIONS} for d in "$@"; do r=$(nearest "$d"); c="$r/.chartroom"; printf "%s\\n%s\\n" "$d" "$r";
if [ -n "$r" ] && drawing "$c"; then echo running; else echo idle; fi;
if [ -n "$r" ] && [ -f "$c/progress.json" ]; then tr -d "\\n" < "$c/progress.json"; fi; printf "\\n";
if [ -n "$r" ] && [ -f "$c/chart.json" ]; then head -c ${ABOUT_BYTES} "$c/chart.json" | tr -d "\\n"; fi; printf "\\n"; done`;

export const FIND_ENDED = `${FUNCTIONS} while [ "$#" -gt 1 ]; do c="$1/.chartroom"; l="$c/asks/$(basename "$2" .json).log"; [ "$2" != progress.json ] || l="$c/draw.log";
if [ ! -d "$1" ]; then echo gone; elif [ "$2" = progress.json ] && drawing "$c"; then echo running; elif answering "$c/$2"; then echo running; else echo idle; fi;
if [ -f "$c/$2" ]; then tr -d "\\n" < "$c/$2"; fi; printf "\\n"; last "$l"; printf "\\n";
if [ "$2" = progress.json ] && [ -f "$c/chart.json" ]; then head -c ${ABOUT_BYTES} "$c/chart.json" | tr -d "\\n"; fi; printf "\\n"; shift 2; done`;

export const START_DRAW = `${FUNCTIONS} [ "\${1%/}" != "\${HOME%/}" ] || { echo "the home folder is not a project: pick one" >&2; exit 4; };
command -v bun >/dev/null 2>&1 || { echo "bun is not on the PATH the Herdr app runs programs with" >&2; exit 4; };
[ -f "$2" ] || { echo "there is no $2: run install.sh again" >&2; exit 4; };
! drawing "$1/.chartroom" || { echo "a drawing runs here already" >&2; exit 4; };
cd "$1" && mkdir -p .chartroom && : >.chartroom/draw.log && (nohup bun "$2" "$1" $3 </dev/null >.chartroom/draw.log 2>&1 &) && echo started`;

export const COUNT_FILES = `[ "\${1%/}" != "\${HOME%/}" ] && command -v bun >/dev/null 2>&1 && [ -f "$2" ] || exit 4; exec bun "$2" "$1" --count`;
export const BIG_FILES = 5000;

const FILES_A_CALL = 40;
const CALLS_AT_ONCE = 4;
const CALL_SECONDS = 20;
export const grouped = (count) => String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const costOfCalls = (calls) => ({ calls, seconds: Math.ceil(calls / CALLS_AT_ONCE) * CALL_SECONDS });

// A call holds files of one part, so most hold fewer than 40. How many parts there will be is not known before a first drawing:
// the square root of the files comes close for charts of up to 1,000 files, and is on the high side for a bigger one.
export const costOf = (files) => costOfCalls(Math.min(files, Math.ceil(files / FILES_A_CALL + Math.sqrt(files))) + 1);

export function fromScratchWords({ name, sizes }) {
  const files = sizes.reduce((sum, size) => sum + size, 0);
  const { calls, seconds } = costOfCalls(sizes.reduce((sum, size) => sum + Math.ceil(size / FILES_A_CALL), 1));
  const minutes = Math.round(seconds / 60);
  const hours = Math.round((seconds / 3600) * 2) / 2;
  const long = seconds < 60 ? "under a minute" : minutes < 90 ? `about ${minutes} minute${minutes === 1 ? "" : "s"}` : `about ${hours} hour${hours === 1 ? "" : "s"}`;
  const which = files === 1 ? "the one file" : `all ${grouped(files)} files`;
  return {
    ask: `Draw ${name} again from scratch?`,
    detail: `Your Claude names the parts again and describes ${which}: about ${grouped(calls)} calls, ${long}. The chart stays until the new one is done.`,
  };
}

export const STOP_DRAW = `${FUNCTIONS} drawing "$1/.chartroom" || { echo "no drawing runs there" >&2; exit 1; }; kill "$(cat "$1/.chartroom/pid")"`;

function recordFrom(line, file) {
  if (!line) return null;
  try {
    return JSON.parse(line);
  } catch (error) {
    console.log(`chartroom: ${file} is not JSON yet: ${error.message}`);
    return null;
  }
}

const progressFrom = (line, folder) => recordFrom(line, `${folder}/.chartroom/progress.json`);

export function mapFrom(stdout) {
  const lines = stdout.split("\n");
  const [folder, state, progressLine, log, chartLine] = lines;
  const [kind, stamp = null] = (chartLine || "none").split(" ");
  const size = stamp ? Number(stamp.split(":")[0]) : 0;
  return { folder, isDrawing: state === "running", progress: progressFrom(progressLine, folder), log: (log ?? "").trim(), kind, stamp, size, text: size > INLINE_BYTES ? null : lines.slice(5).join("\n") };
}

function aboutFrom(start, folder) {
  const end = start.indexOf(',"nodes":[');
  if (end < 0) return {};
  try {
    const { meta, project } = JSON.parse(`${start.slice(0, end)}}`);
    return { name: project?.name ?? null, summary: project?.summary ?? "", files: meta?.counts?.files ?? null, drawnAt: meta?.generatedAt ?? null };
  } catch (error) {
    console.log(`chartroom: the start of the chart in ${folder} could not be read: ${error.message}`);
    return {};
  }
}

export function homeFrom(stdout) {
  const lines = stdout.split("\n");
  const found = new Map();
  for (let at = 0; at + 5 <= lines.length; at += 5) {
    const [folder, root, state, progress, start] = lines.slice(at, at + 5);
    found.set(folder, { root: root || null, isDrawing: state === "running", progress: progressFrom(progress, root), hasChart: Boolean(start), ...aboutFrom(start, root) });
  }
  return found;
}

export function endedFrom(stdout, asked) {
  const lines = stdout.split("\n");
  return asked.map(({ folder, file }, at) => {
    const [state, record, log, start] = lines.slice(at * 4, at * 4 + 4);
    return { state, record: recordFrom(record, `${folder}/.chartroom/${file}`), log: (log ?? "").trim(), name: aboutFrom(start ?? "", folder).name ?? null };
  });
}

export function chartedFrom(stdout) {
  const charted = new Map();
  for (const line of stdout.split("\n")) {
    const tab = line.indexOf("\t");
    if (tab > 0) charted.set(line.slice(0, tab), line.slice(tab + 1) || null);
  }
  return charted;
}

export const START_ASK = `command -v bun >/dev/null 2>&1 || { echo "bun is not on the PATH the Herdr app runs programs with" >&2; exit 4; };
[ -f "$2" ] || { echo "there is no $2: run install.sh again" >&2; exit 4; };
cd "$1" && mkdir -p .chartroom/asks && : >".chartroom/asks/$3.log" && (nohup bun "$2" "$1" "$3" "$4" </dev/null >".chartroom/asks/$3.log" 2>&1 &) && echo started`;

// By when each was asked, which is its name: a file is as new as its answer.
export const FIND_ASKS = `${FUNCTIONS} ls "$1/.chartroom/asks" 2>/dev/null | grep -E "^[0-9]+\\.json$" | sort -rn | head -n 200 | while IFS= read -r n; do answer "$1/.chartroom/asks/$n"; done`;

export const STOP_ASK = 'ps -p "$1" -o command= 2>/dev/null | grep -q "draw/ask.js" || { echo "that question is answered already" >&2; exit 1; }; kill "$1"';

// Tells a process that has not begun yet not to ask: it looks for this mark once its record is there. Each explanation of a card
// goes by the same key, so its mark says when it was asked for.
export const stopMark = (id, since = null) => (since ? `${id}-${since}` : id);
export const CALL_OFF = 'mkdir -p "$1/.chartroom/asks" && : >"$1/.chartroom/asks/$2.stop"';

// A restart of the computer takes the process along, but not the record that says it still answers.
export const END_ASK = `${FUNCTIONS} f="$1/.chartroom/$2.json"; ! answering "$f" && asking "$f" || exit 1;
sed 's/"status":"asking"/"status":"stopped"/' "$f" > "$f.tmp" && mv "$f.tmp" "$f"`;

export const WHY_NOT_ASKED = `${FUNCTIONS} last "$1/.chartroom/asks/$2.log"`;

const RUNNING = "running ";

export function asksFrom(stdout) {
  const asks = [];
  for (const line of stdout.split("\n")) {
    if (!line.trim()) continue;
    const isRunning = line.startsWith(RUNNING);
    try {
      asks.push({ ...JSON.parse(isRunning ? line.slice(RUNNING.length) : line), ...(isRunning && { isRunning }) });
    } catch (error) {
      console.log(`chartroom: an answer was left out, as it is not JSON yet: ${error.message}`);
    }
  }
  return asks;
}

export function asksFor(asks, { focus = null, card = null }) {
  if (card) return asks.filter((one) => one.card === card);
  return asks.filter((one) => !one.card && (one.focus ?? null) === focus);
}

export const comparedRepos = (chart) => (chart?.meta?.repos ?? []).flatMap((repo) => [repo.path ?? "", repo.head ?? (repo.isUnborn ? "" : "plain")]);

// Puts each repository a drawing would find now, as reposOf in scan.js does, and that the chart was not drawn with, after the others.
const NEW_REPOS = `nl="
"; known=$nl; i=0; for one in "$@"; do [ $((i % 2)) = 1 ] || known="$known$one$nl"; i=$((i + 1)); done;
here=$(git -C "$root" rev-parse --show-toplevel 2>/dev/null) && [ "$here" != "$(cd "$HOME" 2>/dev/null && pwd -P)" ] || here=;
if [ -n "$here" ]; then case "$known" in (*"$nl$nl"*) ;; (*) set -- "$@" "" new ;; esac;
else for one in "$root"/*/.git "$root"/.[!.]*/.git "$root"/*/*/.git "$root"/*/.[!.]*/.git "$root"/.[!.]*/*/.git "$root"/.[!.]*/.[!.]*/.git; do
  [ -e "$one" ] || continue; r=\${one#"$root"/}; r=\${r%/.git}; in=\${r%/*};
  [ ! -L "$root/$r" ] && [ ! -L "$root/$in" ] && { [ "$in" = "$r" ] || [ ! -e "$root/$in/.git" ]; } || continue;
  case "/$r/" in (*/node_modules/*|*/vendor/*|*/dist/*|*/.next/*|*/.nuxt/*|*/.svelte-kit/*|*/__pycache__/*|*/.chartroom/*) continue ;; esac;
  case "$known" in (*"$nl$r$nl"*) ;; (*) set -- "$@" "$r" new ;; esac; done; fi`;

// What git lists now, and what it listed when the chart was drawn: G is gone, N newer than the chart, O older, D an older folder.
// LEFT is what git lists no longer. A date says little of a file that was moved in, so an older one that was not listed then is new.
const LISTED_NOW = `BEGIN { FS = "\\t"; isWhole = ENVIRON["IS_NEW"]; while ((getline line < ENVIRON["LIST"]) > 0) { if (line == "*") { isWhole = 1; continue }
  split(line, one, "\\t"); if (one[1] != ENVIRON["REPO"]) continue; path = substr(line, length(one[1]) + length(one[2]) + 3); if (sub(/^~/, "", one[2])) isOther[path] = 1; was[path] = one[2] } }
{ path = substr($0, 3); if (path == "" || path in seen) next; seen[path] = 1 }
$1 == "G" { print "GONE\\t" path; next }
$1 == "D" || ($1 == "O" && (path in was ? was[path] == "unread" || path in isOther : !isWhole)) { next }
{ print (path in was && was[path] != "unread" ? "READ\\t" was[path] "\\t" path : "CHANGED") }
END { for (path in was) if (!(path in seen)) print "LEFT\\t" was[path] "\\t" path }`;

// The answers of git, a line for each path, then an empty line, then the paths with the hash each had.
const COMPARED = `BEGIN { FS = "\\t" } !asked && $0 == "" { asked = 1; next } !asked { split($0, one, " "); hash[++n] = $0 ~ / missing$/ ? "gone" : one[1]; next }
{ path = substr($0, length($1) + 2); now = hash[++i]; then = ENVIRON["WITH_HEAD"] ? hash[++i] : now; if (now != $1 && now == then) print (now == "gone" ? "GONE\\t" path : "CHANGED") }`;

// Prints a line for each file that is gone, as only the chart knows whether it had it, and then the commits and the files changed since.
// Work that was not committed when the chart was drawn is compared by its hash, unless a commit since says it changed.
// A repository the chart was not drawn with counts all its commits.
// Without optional locks, as git status takes index.lock to save what it saw, and a commit or rebase meanwhile fails.
export const CHANGED = `root=$1; chart=$2; shift 2; commits=0; files=0; export LC_ALL=C GIT_OPTIONAL_LOCKS=0; tab=$(printf "\\t");
LIST="$(dirname "$chart")/uncommitted"; since=$LIST; [ -f "$LIST" ] || { since=$chart; LIST=/dev/null; }; export LIST;
of() { printf "%s\\n" "$found" | sed -n "s/^$1$tab//p"; };
lines() { tr "\\0\\n" "\\n?"; };
${NEW_REPOS};
while [ $# -ge 2 ]; do r=$1; d="$root\${r:+/$r}"; at="\${r:+$r/}"; h=$2; shift 2; n=0; new=;
  if [ "$h" = plain ]; then [ -n "$here" ] || continue; h=new; fi;
  if [ "$h" = new ]; then h=; new=1; fi;
  if [ -n "$h" ]; then
    n=$(git -C "$d" rev-list --count "$h..HEAD" -- . 2>/dev/null) || n=1;
    if [ "$n" = 0 ] && ! git -C "$d" diff --quiet "$h" HEAD -- . 2>/dev/null; then n=$(git -C "$d" rev-list --count "HEAD..$h" -- .); [ "$n" != 0 ] || n=1; fi;
  fi;
  top=$(git -C "$d" rev-parse --show-toplevel 2>/dev/null) || { commits=$((commits + n)); continue; }; in=$(git -C "$d" rev-parse --show-prefix 2>/dev/null);
  found=$({ git -C "$d" -c status.renames=false status --porcelain -z --untracked-files=all -- . 2>/dev/null | lines | cut -b4-; [ -n "$h$new" ] || git -C "$d" ls-files -z --full-name -- . | lines; } | while IFS= read -r p; do case "$p" in (.chartroom*|*/.chartroom*|*/) ;; (*)
    if [ ! -e "$top/$p" ] && [ ! -L "$top/$p" ]; then printf "G\\t%s\\n" "$p"; elif [ "$top/$p" -nt "$since" ]; then printf "N\\t%s\\n" "$p"; elif [ -d "$top/$p" ]; then printf "D\\t%s\\n" "$p"; else printf "O\\t%s\\n" "$p"; fi ;; esac; done | REPO="$r" IS_NEW="$new" awk '${LISTED_NOW}');
  read=$(of READ); left=$(of LEFT);
  [ -z "$read" ] || found="$found
$({ printf "%s\\n" "$read" | cut -f2- | (cd "$top" && git hash-object --stdin-paths 2>/dev/null); echo; printf "%s\\n" "$read"; } | WITH_HEAD= awk '${COMPARED}')";
  [ -z "$left" ] || found="$found
$({ printf "%s\\n" "$left" | cut -f2- | while IFS= read -r p; do printf "HEAD:%s\\n%s:%s\\n" "$p" "\${h:-0000000000000000000000000000000000000000}" "$p"; done | git -C "$top" cat-file --batch-check 2>/dev/null; echo; printf "%s\\n" "$left"; } | WITH_HEAD=1 awk '${COMPARED}')";
  of GONE | while IFS= read -r p; do printf "%s\\n" "$at\${p#"$in"}"; done;
  f=$(printf "%s\\n" "$found" | grep -c "^CHANGED$"); [ -n "$h" ] || { [ -z "$new" ] && [ "$f" = 0 ] && [ -z "$(of GONE)" ]; } || n=$(git -C "$d" rev-list --count HEAD -- . 2>/dev/null) || n=0;
  commits=$((commits + n)); files=$((files + f)); done; echo "$commits $files"`;

export function changedFrom(stdout, chart) {
  const lines = stdout.trimEnd().split("\n");
  const [commits, files] = lines.pop().split(" ").map(Number);
  return { commits: commits || 0, files: (files || 0) + lines.filter((path) => chart.files.has(path)).length };
}

export function explainKey(card) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < card.length; i += 1) hash = Math.imul(hash ^ card.charCodeAt(i), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, "0");
}

export const FIND_EXPLAIN = `${FUNCTIONS} answer "$1/.chartroom/explains/$2.json"`;
