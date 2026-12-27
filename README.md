# Chartroom

[![Tests](https://github.com/PieterLuypaert/chartroom/actions/workflows/test.yml/badge.svg)](https://github.com/PieterLuypaert/chartroom/actions/workflows/test.yml) [![Release](https://img.shields.io/github/v/release/PieterLuypaert/chartroom?sort=semver)](https://github.com/PieterLuypaert/chartroom/releases/latest)

Chartroom is an add-on for the [Herdr app](https://herdr.dev) that draws an interactive map of a codebase. The app's parts show up as cards, with lines showing what uses what, and you can open each part to see what's inside. The developer's own Claude names the parts and describes every file, so people can find their way around a project, search it, see what a change would affect, and ask questions about any piece of it.

![The Chartroom's own chart: the whole app, the part Chart drawing picked with its lines lit, and beside the chart Claude's explanation of it: how it works, what it is connected to and what to watch out for](docs/whole-app-explained.png)

Go inside a part to see what it is made of:

![Inside Chart drawing: its four parts, Chart builder picked with its lines lit, and beside the chart what it does, what it uses and what uses it](docs/inside-chart-drawing.png)

**Impact** shows what a change to a part or file can reach. Pick a card and press `i`: every card that depends on it lights up, marked with how many steps away it is, and the rest dims. The details count the parts and files, group them by step, and show the chain back to the card picked. **Uses** turns the question around, to what the card relies on, and **Direct only** keeps what is one step away. It comes straight from the imports and requests in the code, without Claude, so it is instant.

Here, everything that Chart builder relies on: Project scan, Claude helpers, the panel and ELK layout directly, and Connection finder and git through Project scan:

![What Chart builder relies on, all steps: Project scan, Claude helpers, the Chart panel and ELK layout lit one step away, Connection finder and git two, the rest dimmed, and in the details: 6 parts and 35 files it relies on](docs/impact-chart-builder.png)

**Explain** has your own Claude tell what a card does, how it works and what to watch out for. Press `e`, and the explanation takes its place in the details when it is done:

![Claude explaining Project scan: the card lit on the chart, and in the details the place of the explanation, with "Your Claude is reading it" and a button to stop](docs/explaining-project-scan.png)

**Ask** a question about a card or a whole level, on the model you pick:

![The question "Where do I start reading?" about Chart builder, asked on Sonnet 5.5, while Claude is reading the code](docs/asking-chart-builder.png)

## Features

| Feature | What you get |
|---|---|
| **Explore** | Each level in three bands: what uses a part, what is inside it, what it uses. Lines show what uses what. Double-click a card to go inside, scroll to zoom, drag to move, press `0` to see the whole level. `b` goes back to the level and card you came from, and `⇧B` forward again. |
| **Find** | Go straight to a part or file by its name, a path, or a route such as `GET /orders`. |
| **Impact** | Everything that depends on the card picked, any number of steps away, lit on the chart. The details group it by step and show the chain back to it. No Claude needed, so it is instant. |
| **Open** | A file or endpoint opens in your editor (`$VISUAL` or `$EDITOR`, else `vi`), an endpoint at its line. |
| **Explain** | Your Claude explains any card: what it does and how it fits in. |
| **Ask** | Ask about a card or a level, and see the cards in the answer lit on the chart. **Reply** to an answer to ask on from it. Pick the model it is asked on. |
| **Hear when it is ready** | Close the Chartroom while your Claude works. A message says when the chart, the explanation or the answer is ready, and a click opens it on that card. |
| **Save as a picture** | Press `c` to save the level you see, with what is lit, as an SVG that stays sharp at any size and, on macOS, a PNG. For a README, a slide, or someone without Herdr. |
| **Save as a web page** | Press `⇧C` to save the whole chart as one HTML file for someone without Herdr. It opens in any browser, on a phone and without a network: go inside a part and up again, zoom, and pick a card to light its lines and read what it does. It says what goes in before it is saved: names, paths, endpoints, descriptions and what uses what, and no other code. |
| **Stay current** | The panel sees when the code moves on. An update re-describes only the files that changed, and keeps the explanations of the rest. |
| **See what is new** | After an update, the parts and files that are new, changed or moved say so in green, and the details list them, with what was removed. Press `w`, or click the button with the count, to turn it off and see the plain chart. |
| **Draw again** | The parts named anew and every file described again. It says the files, calls and time first, and the chart stays until the new one is done. |
| **Details** | What a card or level holds, beside the chart or under it. Drag their edge to resize them, or fold them away. |
| **Fits in** | Follows the focused space or any project you pick, full size in a tab or as a side panel, in your Herdr theme's colors. |

## Install

Needs the Herdr app, [Bun](https://bun.sh), `git`, `jq` and the Claude Code CLI, logged in.

**With your agent.** Paste this into Claude Code, or another agent on your computer:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/PieterLuypaert/chartroom
It draws with the scripts beside it in the repo, so clone the whole repo to a folder that stays and run its ./install.sh instead of copying the mod folder.
```

**By hand.**

```sh
git clone https://github.com/PieterLuypaert/chartroom.git
cd chartroom
./install.sh
```

Run it with the Herdr app open. It links the mod, binds its keys and adds a **Chartroom** button to your layout's tab bar. Herdr replaces its own layouts on every start, so when one of those is shown, `install.sh` puts the Chartroom into a copy of it, such as `main-chart`, and shows that. After pulling, run `./install.sh` again and restart Herdr.

Then click **Chartroom** or press `⌥⌘F`; `⌥⇧⌘F` opens it as a side panel. It opens on your latest charts and the projects of your open spaces: click a chart to open it, or **Draw** beside a project without one. **‹ Chartroom** or `h` brings you back there.

## Releases

What changed in each release is in [CHANGELOG.md](CHANGELOG.md) and on the [releases page](https://github.com/PieterLuypaert/chartroom/releases). `main` is always the newest; to stay on a release instead, check out its tag in your clone, then run `./install.sh` again and restart Herdr:

```sh
git fetch --tags
git checkout v1.0.0
./install.sh
```

## How it works

Drawing has two halves. **Without Claude**, a scan reads every file and finds what it imports (JavaScript, TypeScript, Python, Go, PHP, Java, Kotlin, Rust, Dart, Ruby, Elixir, C#, Swift) and which web requests reach which endpoints: those are the chart's lines. A C#, Swift or Elixir file, or a Ruby file in a Rails app, mostly imports no files: it sees the types of its namespace and its usings, of its module and the modules it imports, the modules it names in full or through an alias, or the classes Rails loads by name. Its lines come from the names it writes, each looked up in the scopes it has. A Java or Kotlin file also uses the types of its own package with no import, found the same way. **Your Claude** then groups the files into the app's parts and names them, in one read-only `claude -p` call, and describes every file in a line, in batches on a faster model. The chart is written to `.chartroom/` in the project, kept out of git.

Everything runs locally, on your own Claude subscription. Claude only gets tools that read: it never changes your code.

Every code file is charted, however large the project.

## Development

```sh
bun test                          # unit and end-to-end tests, no Claude or Herdr needed
herdr-app check mods/chartroom    # load the mod once
bun scripts/check-descriptions.js --compare <folder>   # how true a chart's descriptions are, judged by Opus (uses your Claude)
bun draw/draw.js <folder>         # draw a chart from the command line
```

`draw/` holds the drawing, `mods/chartroom/` the panel. [RECIPE.md](RECIPE.md) describes the Chartroom for an agent to build from an empty folder.

## License

[MIT](LICENSE)
