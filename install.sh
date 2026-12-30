#!/bin/sh
#   ./install.sh [layout]     the layout to add the panel to; default: the one shown now
set -eu

here=$(cd "$(dirname "$0")" && pwd -P)
app_home="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
stamp=$(date +%Y%m%d-%H%M%S)

fail() { echo "install: $*" >&2; exit 1; }

# A new terminal on macOS does not search ~/.local/bin.
herdr=$(command -v herdr-app 2>/dev/null || true)
if [ -z "$herdr" ] && [ -x "$HOME/.local/bin/herdr-app" ]; then herdr="$HOME/.local/bin/herdr-app"; fi
[ -n "$herdr" ] || fail "needs herdr-app, the Herdr app's command line, on the PATH or in ~/.local/bin"
command -v jq >/dev/null 2>&1 || fail "needs jq on the PATH (brew install jq)"
command -v bun >/dev/null 2>&1 || fail "needs bun on the PATH (https://bun.sh)"
[ -d "$app_home/layouts" ] || fail "no Herdr app at $app_home: open the app once first"
command -v claude >/dev/null 2>&1 || echo "install: no claude on the PATH: drawing a chart needs the Claude Code CLI, logged in" >&2

is_chartroom_link() {
  case "$(readlink "$1")" in
    */mods/chartroom) return 0 ;;
    *) return 1 ;;
  esac
}

# The app does not see edits behind the link: linking again reloads the mod.
link_mod() {
  src="$here/mods/chartroom" dest="$app_home/mods/chartroom"
  if [ -L "$dest" ] && is_chartroom_link "$dest"; then
    from=$(readlink "$dest")
    rm "$dest" && ln -s "$src" "$dest"
    if [ "$from" = "$src" ]; then echo "mod: linked again, so the app loads it anew"; else echo "mod: linked here instead of $from"; fi
    return
  fi
  if [ -e "$dest" ] || [ -L "$dest" ]; then fail "$dest is there already and is not a chartroom checkout's mod: move it aside first"; fi
  ln -s "$src" "$dest"
  echo "mod: linked $dest"
}

# A file moved over a link takes its place, and keys.json can be a link into someone's dotfiles.
followed() {
  at=$1 links=0
  while [ -L "$at" ] && [ "$links" -lt 40 ]; do
    to=$(readlink "$at") links=$((links + 1))
    case "$to" in /*) at=$to ;; *) at="$(dirname "$at")/$to" ;; esac
  done
  printf '%s\n' "$at"
}

add_keys() {
  keys=$(followed "$app_home/keys.json") ours="$here/keys.json" kept=""
  if [ ! -f "$keys" ] || ! grep -q '[^[:space:]]' "$keys"; then echo '{}' >"$keys" && kept=new; fi
  for key in $(jq -r '.global | keys[]' "$ours"); do
    action=$(jq -r --arg k "$key" '.global[$k]' "$ours")
    bound=$(jq -r --arg k "$key" '.global[$k] // empty' "$keys")
    if [ "$bound" = "$action" ]; then echo "key: $key already does $action"; continue; fi
    case "$bound" in
      ""|layout.toggle:chartroom|chartroom.*) ;;
      *) echo "key: $key does $bound; bind $action to a free key in $keys yourself" >&2; continue ;;
    esac
    if [ -z "$kept" ]; then cp "$keys" "$app_home/keys.json.backup-$stamp" && kept=yes; fi
    jq --arg k "$key" --arg a "$action" '.global[$k] = $a' "$keys" >"$keys.tmp" || { rm -f "$keys.tmp"; fail "could not set $key in $keys"; }
    mv "$keys.tmp" "$keys"
    echo "key: $key does $action${bound:+ (it did $bound)}"
  done
  if [ "$kept" = yes ]; then echo "key: keys.json was kept as keys.json.backup-$stamp"; fi
}

shown_layout() {
  jq -r '.layout // "main"' "$app_home/shared.json" 2>/dev/null || echo main
}

narrow_panel() {
  name=$1 file=$2
  if ! jq -e '[.. | objects | select(.id? == "chartroom" and (.max // 0) > 600)] | length > 0' "$file" >/dev/null; then echo "layout: $name has the panel already"; return; fi
  cp "$file" "$file.old-$stamp"
  jq '(.. | objects | select(.id? == "chartroom")) |= (.max = 600 | if (.size.px // 0) > 600 then .size.px = 460 else . end)' "$file.old-$stamp" >"$file.tmp" || { rm -f "$file.tmp"; fail "could not narrow the panel in $name"; }
  mv "$file.tmp" "$file"
  echo "layout: the panel in $name is at most 600 px wide now ($name.json was kept as $name.json.old-$stamp)"
}

own_layout() {
  layout=$1
  [ -f "$app_home/layouts/$layout.json" ] || fail "there is no layout $app_home/layouts/$layout.json"
  if ! jq -e '[.. | objects | select(.id? == "chartroom")] | length > 0' "$app_home/layouts/$layout.json" >/dev/null 2>&1; then
    why=$(jq -f "$here/layout.jq" "$app_home/layouts/$layout.json" 2>&1 >/dev/null) \
      || fail "the Chartroom cannot go into $layout: $(echo "$why" | sed 's/^jq: error (at [^)]*): //')"
  fi
  jq -e --arg n "layout:$layout" 'has($n)' "$app_home/installed.json" >/dev/null 2>&1 || return 0
  copy="$layout-chart"
  if ! "$herdr" status >/dev/null 2>&1; then
    fail "$layout is one of Herdr's own layouts, which Herdr replaces on every start, so the Chartroom goes into a copy of it, $copy. Open the Herdr app and run this again: it makes the copy and shows it."
  fi
  if [ -f "$app_home/layouts/$copy.json" ]; then
    "$herdr" do layout.switch "{\"name\":\"$copy\"}" >/dev/null || fail "could not show $copy"
    echo "layout: $layout is one of Herdr's own; showing $copy, the copy an earlier install made"
  else
    "$herdr" do layout.clone "{\"name\":\"$layout\",\"as\":\"$copy\"}" >/dev/null || fail "could not copy $layout to $copy"
    tries=0
    while [ ! -f "$app_home/layouts/$copy.json" ] && [ "$tries" -lt 50 ]; do sleep 0.1; tries=$((tries + 1)); done
    [ -f "$app_home/layouts/$copy.json" ] || fail "Herdr did not write $copy"
    echo "layout: $layout is one of Herdr's own, which it replaces on every start; the Chartroom goes into a copy, $copy, shown now (ctrl-shift-l switches layouts)"
  fi
  layout=$copy
}

add_blocks() {
  name=$1 file="$app_home/layouts/$1.json"
  if jq -e '[.. | objects | select(.id? == "chartroom")] | length > 0' "$file" >/dev/null; then narrow_panel "$name" "$file"; return; fi
  cp "$file" "$file.old-$stamp"
  jq -f "$here/layout.jq" "$file.old-$stamp" >"$file.tmp" || { rm -f "$file.tmp"; fail "could not add the panel to $name"; }
  mv "$file.tmp" "$file"
  jq -e '[.. | objects | select(.id? == "chartroom-button")] | length > 0' "$file" >/dev/null \
    || echo "layout: $name has no tab bar (a block with id \"tabs\", or drawn by the tabs or terminals-bar mod), so it gets the panel without the button. To add it yourself, put this block at the end of your tab bar's row: {\"id\": \"chartroom-button\", \"type\": \"block\", \"size\": {\"px\": 108}, \"window_drag\": true, \"content\": {\"mod\": \"chartroom\", \"props\": {\"button\": true}}}" >&2
  echo "layout: added the panel and the button to $name ($name.json was kept as $name.json.old-$stamp)"
}

install_packages() {
  if (cd "$here" && bun install --frozen-lockfile >/dev/null 2>&1); then echo "packages: installed"
  else echo "packages: bun install failed, so the charts get the plain layout until it works" >&2; fi
}

own_layout "${1:-$(shown_layout)}"
link_mod
install_packages
add_keys
add_blocks "$layout"
"$herdr" check "$app_home/mods/chartroom"
echo "Chartroom in the tab bar, or cmd-alt-f, opens it full size; cmd-alt-shift-f opens it beside the terminals."
