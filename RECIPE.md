# Chartroom

An interactive map of a project's code, drawn and explained by the person's own Claude. Claude names the
app's parts and describes every file; the chart shows one level at a time, as cards joined by lines for what
uses what. Claude explains any card and answers questions about a card or a level, lighting the cards it
names. It only reads the code, on the person's own Claude subscription. A **Chartroom** button in the tab bar
opens it.

![Chartroom](preview.png)

![Chartroom: inside a part, a card picked with its lines lit and its details beside the chart](docs/inside-chart-drawing.png)

## What you see

Everything sits on `t.chrome`, with 13px `t.foreground` text and 1px `t.border` rules. Top to bottom:

- **Home.** The Chartroom opens on it each time: when the side panel is shown, and when the tab bar button or ⌥⌘F
  opens or selects its tab. A click opens a project on the level and the card you last saw it on; one whose chart cannot be read opens with the reason
  and **Draw the chart**, and **Draw** on home draws it. Going to another tab and back leaves a tab as it was, and **Full size** from the side
  panel goes straight to its chart. In the side panel a header holds "Chartroom" and the close button; a tab has none,
  since Herdr names it above. Below, in a scrolling column of at most 860px: "Your charts" (22px, 18px under 480px
  wide) over "Pick up where you were, or draw a new one.", then "Latest charts", newest first, one being drawn before
  those: cards in three columns, two under 700px, one under 480px, 10px apart. A card (12px radius, `t.border`,
  `t.background`, at least 132px high in columns) has the chart's name in 13.5px semibold, chips (10.5px, `t.border`)
  for its machine and "This space", its summary in 12px `t.muted` cut after three lines (one line in one column), and
  in 11px `t.dim` its files and "drawn 2 h ago"; two charts of one name show their folders instead of their files.
  While it is drawn: a 4px bar, "Drawing, 53%" and the time left. Then "No chart yet": one frame with a 44px row per
  project of an open space (folder icon, name, folder, a 26px **Draw** or **Go on**), and **Choose a folder…** last. A
  row opens the project's own screen; its button also starts the drawing. The card of the chart opened last has an
  `t.accent` frame: `↵` goes back to it, with its level, card and zoom as they were. The arrows walk the cards as they
  stand and then the rows, `esc` closes the panel. Home stays until the chart you open is read, with a spinner on its
  card, also when the arrows go on to another, and says so in `t.blocked` when it cannot be. Without a chart: "Welcome aboard" and "Your projects".
- **Header, 42px** (8px padding): **‹ Chartroom** in semibold goes home (`h`); inside a part of a wide view the arrow is
  left to the button that goes a level up, and under 420px wide only the arrow is left. Then the project button (24px
  high, at most 220px wide, 1px `t.border` frame, `t.accent` while the picker is open, 11.5px `t.muted`; a
  pin icon when the project was picked rather than followed, the chart's name, a chevron-down). While a
  chart shows in a narrow view, the **search box** follows (24px high, 220px wide, 6px radius, `t.border` frame, 11.5px
  `t.muted`): a 13px search icon, "Search" and a `/` keycap (16px, 4px radius, 10.5px `t.dim`), with the
  tooltip "Search the chart (/)"; 320px while open. It is the first to give way when the header is short,
  down to its icon.
  Then a spacer, a 13px spinner while the chart is read again, and **↻ Update** (26px, 12px `t.muted`; `t.accent`
  with a 1px accent frame when the code has moved on or files have no description). For the Chartroom's own chart, a chevron beside it
  (12px, a 1px `t.border` line between them, "More ways to draw the chart") opens a 260px menu in the
  dropdowns' frame, as the model list works: **Update** ("Only what changed since the chart", `u`) and
  **Draw again from scratch…** ("The parts and every file, anew", `⇧U`), two-line rows of 40px with the
  key on the right, none lit until the pointer or an arrow key reaches it. In the side panel only, two 26px icon buttons follow: **full size** (square) and
  **close** (x).
  In a wide view (from 900px) the header holds the path too, and there is no row under it. Below the top level a
  back chevron stands before the project button and the crumbs follow it, as in the trail. The button is then split
  by a 1px line: the name goes to the top level, the chevron opens the projects. When room is short the search
  gives way first, then the earlier crumbs; the name of the level you are on (at most 240px) stays whole unless the
  search is open. The search stands on the
  right, after the spinner, with its list lined up on its right edge; it keeps its 320px while open. The details
  toggle follows **Update**.
- **Trail, 34px** (12px, narrow view only): a back chevron below the top level, then crumbs from the app's name down,
  between 11px `t.dim` chevrons. Earlier crumbs are `t.muted`, at most 120px wide and clickable; the current
  one is medium `t.foreground`. On the right: a 24px details toggle (`t.selected` while the details show; panel-right icon in a wide view,
  panel-left in a narrow one).
- **Strips, when they apply.** While an update or a drawing from scratch runs and the old chart is looked at:
  34px, a `t.working` spinner, "Updating · Describing every file: 120 of 300 files" ("Drawing from
  scratch · …" for a drawing from scratch), **See the drawing** and **Stop**. When the code has moved on: 36px, a 7px `t.accent` dot, "The code moved on since this chart: 2 commits, 3 files not
  committed" and a solid **Update the chart** (`t.solid`, `t.solid_foreground` text). The same strip says "320 files have
  no description yet." when calls to Claude failed or an answer left files out, before the words about the code when both apply. Before a drawing from
  scratch, in its place: the dot, "Draw Chartroom again from scratch?" (medium), under it "Your Claude names
  the parts again and describes all 35 files: about 7 calls, under a minute. The chart stays until the new
  one is done." (11.5px `t.muted`, wrapping), and under that a solid **Draw again** and a framed **Not
  now**. Errors: one 12px `t.blocked` line, such as "The last drawing failed: …", "… ended before it was done" (its process
  is gone) or "… ended before it began" (it wrote no progress of its own); one you stopped has none.
- **Body**: the chart and the details. From 900px wide, the details sit on the right (340px, left border);
  narrower, under the chart (36% of the height, kept between 150px and 300px, top border). Folded, the chart
  gets the whole width. Their edge can be dragged (`detailsSize` in `layout.js`): from 260px to half the
  panel's width beside the chart, from 120px to 60% of its height under it, a size dragged on a bigger panel
  kept within the smaller one. The edge is a 6px strip over the border, with a column or row resize cursor,
  whose 1px line is `t.accent` while pointed at or dragged; a double-click puts the default size back. The
  details follow the pointer, and the chart is laid out again once, when the drag ends. The panel's own
  strip, not Herdr's `h_resizable`, whose handle takes neither a double-click nor the theme's accent.
- **No status bar.** The keys are behind a `?`: a 28px button 12px from the bottom left corner of the chart, in the
  frame of the zoom buttons across from it. It or `?` (typed, so it works on AZERTY) opens the list of keys 8px above
  it: 10px radius, `t.border` frame, `t.background`, a large shadow, 10px above, 8px below and 14px beside the words.
  Two columns of 236px, one under 380px, in groups 10px apart ("Get around", "The view", "The card you picked", "The
  chart": 11px medium `t.muted`, 20px high), one 24px row per key: its keycaps in 40px (16px, 4px radius, 10.5px
  `t.muted`, as in the search box), then what it does in 12px. A key that does nothing now stands at 40%. `?`, `esc` or
  a press beside it closes the list; any other key does its work and closes it too. The wheel leaves the chart alone
  while it is open.
  A screen without a chart has the `?` in a 40px strip of its own at the bottom, with only the keys of that screen.
- **Back and forward.** `←` and `→`, 22px each, stand in a 28px frame like that of the `?`, 6px to its right. They come
  with the first step there is to go to; the one with nowhere to go stands at 40%.
- **Notes** ("Pick a card first: i lights what depends on it") float for 2.5s in the middle over the chart, 48px from its
  bottom, in the same frame (12px words, 10px and 5px inside), and wrap when they are long.

**The chart** reads left to right (three bands side by side) when the chart area is at least 860px wide,
top to bottom when narrower. In a wide view a heading sits over the cards and moves and zooms with them
(`headingType`, every size times the zoom): at 100%, the level's kind and card count in 13px `t.muted` ("the
whole app · 7 cards", "server · 12 cards", the kind in the word its card has), the name in 24px semibold, never over 32px, and the summary in
13px `t.muted` on 20px lines (under 700px tall: 19px name, 12px summary on 17px lines, cut at two). Each
band has a label pill in 11px medium `t.dim` on `t.chrome` ("Used by  2", "Parts  6" at the top or
"Inside  6" below it, "Uses  3") over a 1px `t.border` rule. No line disappears behind it: where one would, the label
steps to the nearest free place, at most 48px along or, with its rule, 24px up or down, and with none free the line
shows behind its words.

Card sizes at 100%: left to right, inside 236×78 and outside 184×36; top to bottom, 188×50 and 160×32.
A name that does not fit takes a second line, broken between words (16px lines, 15px on a slim card). Its card is
then 64px high top to bottom and 42px when slim; left to right it stays 78px, with one line under the name instead of
two: the impact, else the first route, else the summary. A name still cut then shows whole under the pointer, before the summary.
Outside services always take the outside size. **Inside cards**: 9px radius, `t.background` fill, 1px
`t.border` frame, 14px of room on the left and 11px on the right, a 20px `t.raised` tile with a 12px kind
icon in a column of its own, centred down the card beside its words (so it keeps as much room above it as
below), the name in 13px semibold, and a chevron when the card opens. Left to right, two 11.8px `t.muted` lines say what it does; top to bottom, one 11px
`t.dim` line says what it is ("server · 14 files", or a file's folder and "2 endpoints"). A file card left
to right has one line plus a route chip: the method on `t.accent` at alpha `26`, the path in JetBrains
Mono, "+N" for more. **Outside cards** are pills on `t.chrome` with an icon and a 12.5px `t.muted` name.

Kinds, as word / icon from `mods/workspace-chrome`: ui app / monitor; service server / terminal; worker
background jobs / clock; feature feature / folder; library shared code / layers; data data / archive; config
setup / settings; test tests / circle-check; external outside service / server; file file / file-text; misc
other / folder.

The picked card has a `t.selected` fill and a `t.accent` frame; a card an answer names gets `t.accent` at
alpha `1c` and an accent frame. **Lines** are 1.2px `t.dim` at alpha `b0` (`60` while something is picked
or hovered; on a level with more than 18 lines, `4a` and `26`). A hovered card's lines are `t.accent` at
alpha `90`; the picked card's are 1.8px `t.accent`. Corners round at 9px, and each end has a small ring
(radius 3.2 × zoom, at least 2.4). Below 60% line widths, corners and rings shrink with the zoom (`thinned`), or
rings side by side run into each other. Until the layout arrives: "Laying the chart out…" with a spinner; an
empty level: "Nothing on this level."

**Zoom buttons.** `−` `NN%` `+` (22px high, 12px `t.muted`, only with ELK's layout) float 12px from the bottom right
corner of the chart, over the cards: an 8px radius, a `t.border` frame, `t.background`, a medium shadow. The `NN%` is at
least 42px wide, so `−` stays under the pointer while the number changes. A press on them stops there, or the click
would reach the chart and put the picked card down, and gives the panel the keyboard.
After a 1px line, a button that saves the level as a picture: an arrow into a tray, 12px, drawn as a path
(`save-icon.js`), in `t.muted`, or `t.dim` while it does nothing (no ELK layout, on the way into a card, or one being saved).
Against it an 11px chevron opens a menu above it, as the one beside Update: **Save as a picture** ("This level, as an SVG and a
PNG", `c`) and **Save as a web page…** ("The whole chart, to click through", `⇧C`).

**Details.** With no card picked: the level's name, a pill ("6 parts · 4 files"), its summary, and "Pick a
card to see what it uses and what uses it. Double-click one with › to go inside." With a card picked: its
name, a pill with its kind word, **Inside ›** when it opens or **Open** (a pen icon) when it is a file, and its summary. Then
a row of two buttons, 24px high with a 6px radius and 12px words: **Explain** (an 11px star painted as a path, as
Herdr has no such icon, words in `t.accent`, frame at alpha `44`, ground at alpha `12`, an `e` in 11px; its tooltip
says "Your Claude reads it: what it does, how it works, what to watch out for") and **Show impact** with an `i`.
**Explain** holds its place unseen until the panel knows whether the card is explained, so **Show impact** does
not move, and it goes once asked. When it could not start it says **Try again**, with "Not explained: …" under
the row. Once asked, an 8px box with a 6px accent dot,
"Your Claude explains <card>" over the wait, then "Explained by your Claude · Sonnet" (the model it ran on), "N lit on the chart" and the Markdown text, its bold titles as headings. For a file: its path, line count and
routes, each a row that lights under the pointer and opens the file at its line. Then "Uses  N" and "Used by  N", one 28px row per card: icon, name, what the link carries ("3
links" when nothing is named). A list of more than 60 is in a box that scrolls by itself, at most ten and a half rows high, so that half
a row shows there is more, and lower in low details (`boxRowsIn` in `ui-kit.js`), so that there is always room beside it to scroll the details. Then "Asked  N", at most 8 answer cards (8px radius, `t.background`, accent
frame while lit, at alpha `44` while waiting or replied to): the question in medium with the model it was asked on beside it in 11px `t.dim`
("Opus"), then the answer in Markdown, the wait, or "No answer: …" in `t.blocked`; a finished answer that
names cards adds "3 on the chart: click to light them", the number that light up on this level besides the picked one, or nothing when none does (`cardIdsOn`: the part around this level, or one without a line to it, has no card here). The last answer has a framed **Reply** at its right, 22px
high, which says **Replying** in `t.accent` while the box is on it. Replies stand under the answer they follow in
the same card, a `t.border` line between them; one conversation counts as one in "Asked  N".

The wait stands where the text will come: three 9px lines of 97, 90 and 58% that breathe (`loop` on their
opacity, 35 to 100%, each at a pace of its own), then a breathing 6px `t.working` dot, "Your Claude is reading
the code" (an explanation: "Your Claude is reading it") and a framed **Stop**. The text fades in over it in
400 ms. On the chart, the card asked about breathes under an accent frame and an accent ground at alpha `2b`,
and one whose answer came while another card was picked carries a 9px accent dot on its top right corner. A
card inside a part shows both on that part on the levels above.

At the foot, the question box: 12px radius on `t.background`, its frame `t.accent` while typing. In it, "About
<card or level>" in 11px with its kind's icon, the field (placeholder "Ask your Claude about it", one line
growing to five; on a reply "Reply to <question>" on one line with a 16px × at its right instead of "About"), and a row with the model button, "↵ ask · ⇧↵ new line" once there are words, and a solid
**Ask**, `t.raised` and inert without words. Above it, until something is asked about this card or level or
other words are typed, two or three suggestions as 24px pills. In a side panel whose details are under 320px
high it is one row (icon, name, field, model, **Ask**) without suggestions, with "Reply" and the × in place of icon and name on a reply. The model button is 26px high,
frameless, `t.hover` under the pointer and `t.selected` while open: the model chosen in 12px `t.muted` and a
12px chevron-down. Open, a list hangs over it, 170px wide on `t.background` with a `t.border` frame and an 8px
radius: "Ask on" in 11px medium `t.muted`, then a 28px row per model (Default, Opus 5.5, Opus 5, Opus 4.8,
Sonnet 5.5, Sonnet 5, Sonnet 4.6), `t.selected` under the keys and a
`t.accent` check on the chosen one.

The details' type (`TYPE` in `chart.js`): names 13px; a summary, an explanation, an answer and the field
13px with a 20px line height; a question asked 13px; what a line carries, the hint, a
suggestion and "Not explained" 12px; the headings ("Uses", "Used by", "Asked") 11px medium in
`t.muted`, and a path, the pill, a method chip, "Explained by your Claude" and "lit on the chart" 11px.
Nothing in the details is under 11px. Herdr has no text size setting for mods: its zoom scales them all.

**Tab bar button** (a 108px block): 26px high, 6px radius, a 14px layers icon and "Chartroom" in 12px;
`t.muted` on `t.chrome`, or `t.foreground` on `t.selected` while the space shows its Chartroom tab.

## How it behaves

- **Opening.** The button or ⌥⌘F opens the space's Chartroom tab full size: it selects the tab when there
  is one, else opens a new "Chartroom" tab on the space's project. Pressed again from that tab, it goes back
  to the tab you came from, whatever opened it (after a restart it knows none, and its tooltip promises none). ⌥⇧⌘F shows or hides the side panel. In the panel, `f` opens full size on the
  same level and card: in the Chartroom tab of this space or of the project's own when there is one (the space on its folder first, then one on a folder inside it that does not lead to another chart), which then goes there and with `b` back to where it was (at once when it has that chart open, and not later on when its machine does not answer), else in a new one; × (or `esc` at the top level) closes it and gives the keyboard back to the pane
  that had it.
- **Which project.** It follows the focused pane's folder in the active space. The project button or `p`
  opens a dropdown under the button, over the chart, which stays (the search dropdown's frame: as wide as
  the panel allows up to 440px, at least 260px). Its rows are two lines (40px, 6px radius, `t.selected`
  under the cursor), each with a 14px icon and a 13px accent check on the one charted; the top line is
  12px `t.foreground`, the one under it 11px `t.dim`.
  - **Follow the focused space** first, over "Now: <the focused folder's name>".
  - **The projects** next, between thin `t.border` lines, under the headings "Spaces" (each space's
    project, in the sidebar's order) and "Folders" (those picked by hand), 11px medium `t.dim`. A project
    shows its name, a chip with its machine when not this one, and its chart in 11px words on the right:
    "Checking…", "Charted" (a 6px accent dot), "No chart" or "Not reached" (`t.blocked`, and the second
    line says why instead of the folder). Past seven, they scroll, with a scrollbar (a virtual list: the
    wheel scrolls it, not the chart, and `↑↓` keep the keys' row in view).
  - **Choose a folder…** last (32px; the system folder picker; the last 8 chosen are kept).

  `↑↓` moves, `↵` or a click charts the row, `esc` or `p` closes it, and so does a press outside it,
  which goes no further. A picked
  project shows a pin and stays picked after a restart, and opens on the level, the card, the zoom and the place you last saw it on, whichever of its folders was picked (`lastSeen`: kept under the folder of its chart, so known once that is found). A project of the active space opened from home is followed,
  unless the terminal is in another chart or repository inside it: then it is picked. The chart lives in `.chartroom/` of the folder or the
  nearest folder above it, short of home.
- **No chart yet.** The drawing screen (below) at rest, so nothing moves when it starts: "No chart of <name> yet",
  "Your Claude names the app's parts and describes every file.", the map with its empty cards still at 55%, "Takes a
  few minutes" (15px medium `t.muted`) where the percentage comes, the four steps with nothing filled, and one line on
  whose Claude does the work and what is added to the project. In the middle of the map stand a solid **Draw the
  chart** (`u`) and an outlined **Pick another project** (`p`), below each other where they do not fit side by side. On
  a click the button reads "Starting…" at 70% and the cards start to breathe.
  After a failed drawing the button reads **Try again**, with the reason in `t.blocked` under the title, up to eight
  lines, for which the map gives up rows. On another machine: "It is on <machine>. Drawing a chart needs the project on
  this computer." and only **Pick another project**. With no folder: "No project to chart", "Focus a terminal in a
  project, or pick one here." and a solid **Pick a project**. Neither shows the steps, and nor does a panel under 410px
  tall. While looking: "Looking for a chart…".
- **Before a big first drawing.** Up to 5,000 code files a first drawing starts at once. Above that (`draw.js
  --count`, the scan's own rules, reading no file) a column of at most 620px takes the place of "no chart
  yet": "<name> is a big one", "Your Claude describes its files at most 40 at a time, four calls at once.", one
  bordered box with three figures (18,400 code files, 597 calls to Claude, ~50 min for the first chart; the
  sums of `costOf` in `find.js`: a call holds files of one part, and as nobody knows the parts yet, their number is guessed at the square root of the files), "You can stop at any time: …", a solid **Draw it** (`↵`) and an outlined
  **Not now** (`esc`), which leaves the panel as it was. An update, one from scratch and one that goes on
  show no card.
- **Drawing.** A first drawing fills the view with a column of at most 760px: "Drawing the chart of <name>"
  (22px, 18px below 620px wide), what happens now in a sentence, and **Stop**. Under it the map, a
  `t.background` box of 14px corners with three columns of 74px cards (two of 64px below 620px, one below
  340px). While the code is read nine empty cards breathe (`loop` on opacity) behind a 44px count, "1,223 of
  2,140 code files read"; they stay while Claude names the parts. Then the real top parts fade in one after
  the other: kind icon, name, "150 of 268 files", and an accent layer that grows with the files described.
  The parts Claude is on have a brighter edge and a `t.working` spinner, a finished one an accent check.
  Files in no part count under "Other files", and parts there is no room for share the last card ("6 more
  parts"). Below: the percentage (26px), "about 2 min left" from this run's own pace, "running 4 min", and a
  bar in four pieces, Read (10%), Find the parts (25%), Describe every file (55%) and Draw (10%), with a
  light moving along the current one. All motion is the engine's own (`transition`, `loop`, `spin`), never a
  timer. A drawing keeps running after the panel or the app closes.
- **A drawing that ended early.** Once its parts were named, the same map stays, still and in `t.working`:
  "The drawing was stopped", "The drawing failed" (with the reason in `t.blocked`), "The drawing ended
  early" (killed) or "Your Claude's usage limit was reached", then "1,358 of 2,140 files are described and
  kept. Your limit resets at 3pm.", a solid **Go on from here** (`u`) and **Pick another project**. Before
  that point the view goes back to "no chart yet" with the reason.
- **A drawing that ends early keeps its work.** Once the parts are named, every 10 batches, and when it stops
  or fails, `draw.js` writes the parts and the descriptions so far to `state.json`, marked `isPartial`. The next first drawing or update takes the
  parts and the descriptions from it, by path and hash, and asks Claude only for the rest. Drawing again from
  scratch takes nothing from it, but one that ends early keeps the old description of every file it had not
  come to. At a full usage limit (the `claude` CLI has only words for it, `limitIn` in `claude.js`: "You've
  hit your session limit · resets 3pm") it cuts off its other calls and fails with "Your Claude's usage limit
  was reached. It resets at 3pm. Update goes on where this stopped." ("The next drawing goes on …" without a
  chart; neither before the parts are named, as nothing was kept). A busy server ("not your usage limit") is no full limit.
- **Chart behind the code.** Every 30s while open, git counts the commits past each repo's charted head
  and the uncommitted files changed after the drawing read the code, or gone while the chart still has them: a rename is
  one gone and one new, and the files of a folder that is new to git count one by one. When the drawing read the code, and the git hash
  of each file that was not committed then, are kept in `.chartroom/uncommitted` (its date, a first line `*`, and a line per path, `~` before
  the hash of what is no code): a path that is not in it is new whatever its date, and one that is counts once it
  is changed, deleted, renamed, undone or stashed, and not when its own work is committed, as the commit counts. What git cannot hash
  (`unread`: a link, a shut file) goes by its date, and so does everything in a list without `*`. A chart from
  before the first commit counts all commits once its code differs. A chart without that file is compared with the date of `chart.json`.
  A repository a drawing would find now and the chart does not know, git in a project that had none too, counts all its commits.
  On an older commit than the charted one it counts the commits back.
  Only what is in the charted folder counts. The check runs git without its optional locks, so a commit or rebase of the person
  or an agent never fails on `index.lock`. Above zero, Update lights up and the
  strip shows. `u` updates, describing only the files that changed. The drawing screen takes the chart's place,
  titled "Updating <name>": "Claude is describing what changed: 3 of 7 files.", the parts with changed files
  first, each filling by those ("2 of 4 changed files"), the others quiet with "nothing changed", and a
  percentage of what changed. **See the chart** or `esc` shows the old chart with the strip on top, **See the
  drawing** or `⇧U` goes back, and the updated chart takes over once it is written.
- **Drawing again from scratch.** `⇧U`, or **Draw again from scratch…** in the menu beside Update, asks
  first in a strip: the files the chart holds, about how many calls (one for the parts, and one per 40 files of each part the chart has)
  and about how long (four calls at once, about 20 seconds each), from `fromScratchWords` in `find.js`.
  Only **Draw again** starts it: `draw.js --fresh`, which names the parts and describes every
  file anew. A file whose call failed keeps the name and description it had. The drawing screen takes the chart's place, titled "Drawing <name> again", with the same
  way to the old chart and back as an update. `esc` or **Not now** drops the strip, and so
  does another project. Only for the Chartroom's own chart, on this computer.
- **What is new.** A chart drawn after another one knows which files are new, changed (their code, not their description
  or links), moved (the same code at another path) or removed since. On a card it is a `t.done` line in place of its
  grey one, or above its summary on a wide chart: "new", "changed" or "moved" on a file, "2 new · 4 changed" on a part for all
  that is under it, and "11 changes" when there are more than two kinds. The slim cards around a level say nothing, and a card in an
  impact says that instead. With no card picked the details end in "What is new": the counts, then at most 20 files, each
  with where it is and what happened to it. A click goes to its card; a removed file has none, so its row is quiet.
  `w`, or the button beside the zoom ("18 changes", or "18" on a chart under 420px, on `t.done` at alpha `22`), turns it
  off: the cards are as before, the button is grey and the list is one line with **Show**. That goes for every copy and
  project, and stays. It is on until then, and turning it on puts an impact away. The next update compares again, so
  what was new is no longer. A first drawing says nothing, and there is no button and no `w` when nothing changed.
- **Moving around.** Click a card to pick it: its lines light and fade in; hovering lights a card's lines
  too; arrow keys step through the cards in reading order. A click on the card picked, or on the chart
  around the cards, puts it down: its lines fade back, and the details and answers are the level's again
  (the end of a drag is no click, and a card's click is left to the card). A click around the cards also
  turns the impact off. Double-click or `↵` goes inside a card that
  opens, in two beats: the chart zooms in on the card, words and lines growing along, until it stands in the
  middle and fills most of the view (at most 250%, in 380ms, starting and landing gently), and then the level
  inside fades in, in 300ms. `⌫` or `esc` on the way goes back to what was on screen. `⌫`, `esc`, the back
  chevron or a crumb goes up, with the part you came from picked: the level fades in from near that card and
  backs away in 380ms, to its start, or as far on as it takes to have that card in view, and the one an arrow key picked meanwhile. A level of more than 60 cards does neither, nor does a plainly laid out
  one, one still being laid out, a search result or a row under Impact's **Elsewhere**: the new level only
  fades in, in 180ms. `b` or `←` goes back to the level and the card you looked at before, and `⇧B` or `→` forward again, as
  in a browser. Going inside, up or by the path is a step, and so is a search result, a row in the details that leads to
  another level, or a click on a message (not from the top level a chart opens on, when you had not been on it yet).
  Picking another card is none: back leads to the card picked last on a level, or the one gone into, and passes over a
  step to the card you are on. The level fades in with the zoom and the place it had, with the same
  cards on top and kept in view when the chart is another size by then; laid out anew (after an update, or when it now runs the other way) it opens at its width. `b` on the way into a card goes back to what was on screen, as `⌫` does. An update drops the steps
  whose part or card is gone, as it does a picked card that is no longer on the level, and a level opens with nothing picked when the card no longer stands around it. Each project
  keeps its own last 50, until the panel or tab closes. A press that moves 4px drags the chart (the release is no
  click on the chart); it moves freely as long as 120px stays in view, and a zoom, a fold or another size keeps that much too: the same cards
  stay on top, and a level that now runs the other way starts over with the picked card in view, one laid out plainly keeps about its place with
  that card in view, and so does a project you come back to after a fold or another size on another one. A card found with `/`, picked with the arrow keys, a
  row in the details or a message comes in view, by no more than it takes; one that is in view, or clicked on the chart, moves nothing. With the details folded a click
  picks at once and unfolds them 350 ms later, so that a double-click finds the card where it was; a slower second click goes inside the card of the first, also when it lands beside the cards. The wheel or two fingers zoom around the pointer (60% to 160%, and further out, to 25%, on a
  level that needs it to be in view as a whole); with shift or ⌘ they
  pan. `−`/`+` zoom by 1.2×. A level opens at its width (at most 100%, at least 75%, so a wide
  chart then scrolls sideways). `0` or a click on the % goes from there to the whole level, heading included, in the middle of the
  chart, and from anywhere else back to the width; a level that is whole at its width stays as it is. The tooltip of
  the % says which comes next. On a resize, zoom or fold, cards glide in 220ms and the lines hide until
  they arrive; wheel zoom follows at once.
- **Saving a picture.** `c` or the button beside the zoom asks for a folder and writes the level that was in view at
  that moment: all of it at 100%, also what is out of view, under the kind, the name, the summary and what is lit
  ("Impact of Server", "What Server relies on", named by `sourceLabel` as in the details, each with ", direct only" when that is on, the question asked, or "New since the last drawing"). The name says the same:
  `tide-tables-whole-app`, `tide-tables-inside-server`, `tide-tables-whole-app-impact-server`. A message says where it
  is, and a click on it shows the file in Finder (the folder, on Linux). The same picture saved again replaces the one
  there, known by a mark in the file, made of the project's folder and machine, the level, the card, what is lit and which answer; for any other file with that name, a link too, it takes the next number.
- **Saving a web page.** `⇧C` or the menu shows a strip like the one for drawing again: "Save the whole chart of Tide Tables as
  a web page?", then what goes in ("all 9 files on 8 levels, with their names, paths, endpoints and descriptions, and what uses
  what: the names they import, and the packages, programs and addresses they use. No other code, and no explanations or
  answers. Everyone you give the page can read all of it."), **Save** and **Not now** (`esc`).
  **Save** asks for a folder, and a strip counts the levels ("Saving Tide Tables as a web page · 3 of 8 levels"). It saves
  the chart that was in view then, as `tide-tables-chart.html`, with the message, the mark and the numbering of a picture.
  The page is laid out left to right in the colors of the theme: the path with `‹` on top, the level, and the details beside
  it, or under it on a phone held upright. One press on a card picks it, a second within 400ms goes inside; the wheel, a pinch,
  `−`/`+` and `0` zoom as in the panel; the arrow keys, `↵`, `⌫` and `esc` do what they do there. Each level has an address
  (`#/api.routes`), so Back in the browser goes back and a link opens a level. Going up picks the card you came from. A
  level ELK cannot lay out lists its cards, and the message says how many do. Without scripts the top level and its summary still show.
- **Search.** `/` or a click on the header's search box opens the search. The box becomes its field, where it
  was (`t.accent` frame, 12px, placeholder "Search the chart"), and under it a dropdown drops over the chart,
  which stays: 4px below the box, as wide as the panel allows up to 420px (at least 220px), 8px radius,
  `t.border` frame, `t.background`, a large shadow, 4px inside. It holds at most 20 rows of two lines (40px,
  6px radius, `t.selected` under the cursor), ten before it scrolls, with a scrollbar (a virtual list: the
  wheel scrolls it, not the chart under it, and `↑↓` keep the cursor's row in view): the kind's 14px icon, the
  name in 12px `t.foreground`, an endpoint's route chip, and on the right what it is in 11px `t.dim`
  ("server", "file", "endpoint"); under them, in 11px `t.dim`, where the card sits ("Server › Orders", or the
  app's name at the top). Every word typed must be in a card's name, its path or route, or what it does; a name, a
  path or a route typed exactly comes first (`/orders` is every method there), then a file whose file name is typed exactly, then names that start with the query, then names that hold it, then paths and routes, then the rest, parts
  before files, shorter names first. `↑↓` moves, `↵` or a click on a row goes to the card's level with it
  picked, its lines lit and its details shown (an endpoint goes to its file), and `esc` closes. A press
  anywhere else, the chart included, closes it too, as the field loses the keyboard. Before typing: "A part's
  or file's name, a folder or file path, or a route such as GET /orders."; with nothing found: "Nothing on the
  chart matches." `/` is read by the character typed, so on AZERTY it works with shift. It needs no Claude, so
  it works on a remote project too.
- **Impact.** `i`, or **Show impact** in a card's details (24px, 6px radius, a `t.border` frame, `t.accent`
  while on, "Hide impact"), lights what depends on the card picked, any number of steps away:
  - **Affected cards** are tinted in the accent by how many steps they are from the source (alpha `40`, `26`,
    then `14` from three on) and framed in it. A mark filled with the accent holds the steps in bold
    `t.background`: on a card, a 20px square (5px radius) in the place of the icon's tile, so nothing moves
    when the impact is turned on; on a slim card, a 15px circle in the icon's place. Their
    first line under the name says in the accent how much of them is affected ("21 of 32 files affected",
    "affected"), or with **Uses** on how much is used ("21 of 32 files used", "used"). In the card itself, not over its edge, where the lines' rings sit.
  - **The source's cards** are framed 2px in the accent, the mark holding their icon, the line "source".
  - **The lines** from each affected card towards the source are lit in place of the card picked's.
  - **The rest dims** to 35% opacity, the other lines as on a focused level.
  - **The details** of the source say "Working out what depends on it…" until the walk is done, then show
    its **Impact section** in place of "Uses" and "Used by":
    - **Its head:** the title ("Impact of Orders", or "What Orders relies on"), and ✕ to hide it.
    - **Two switches** (24px, 6px radius, the choice on `t.selected`), both kept per copy of the panel:
      **Used by | Uses** walks the other way, and **All steps | Direct only** keeps only what is one step
      away, on the chart and in the section.
    - **The counts:** "14 parts and 52 files depend on it" (or "it relies on"; "Nothing on the chart depends
      on it."), and in 11px `t.dim` "From the imports and requests the scan found."
    - **The groups:** "Directly", "Through one more", "Through 2 more", each with its rows. A row has the
      card's icon and name, its affected files, and what carries it: one step away, the import's names or
      the endpoint (at most three, "+2"); further, "through" the card one step nearer, or that file's name
      where no other card on the level holds it. A list of more than 60 rows, with those of Elsewhere, is drawn a page at a time,
      as Herdr limits what one draw may take: `‹` "61–120 of 800" `›` over the rows (11px `t.muted`).
    - **Elsewhere:** what is reached with no card on this level, by where it is ("Server › Requests").
    - **Tests:** apart, last, as "Tests  6 files in 2 parts".

    A row picks its card and keeps the source, so a chain can be followed. An Elsewhere row goes to the level
    that holds its part. A row pointed at lights its card on the chart, and shows under it the chain back to
    the source ("Home page → Server client → Tide times → Database client"); a chain longer than six keeps
    its two ends ("… 12 more …").
  - **A card the impact reaches,** when picked, says in a box in the accent's tint "Depends on Database
    client · 2 steps" (turned round, "Database client relies on it"), its chain, and "Back to Database
    client ›". On the chart, its tooltip is its chain.

  The source is kept apart from the card picked: the impact stays as the levels change, inside a part its
  files light one by one, and a card picked by hand becomes the source. `i`, `esc` or a click on the chart
  around the cards turns it off, as do reading the chart again and another project; with no card picked, `i` says in a note
  "Pick a card first: i lights what depends on it".
- **Open in the editor.** **Open** or `o` on a file card opens the file in the person's editor, a click on one
  of its endpoints at that endpoint's line. The editor is `$VISUAL`, else `$EDITOR`, else `vi`, as the login
  shell sets them, since apps opened from the Finder miss `.zshrc`. It starts in a new terminal to the right of
  the focused pane, in the project's folder, and gets the line as `+<line>`. VS Code, Cursor and Zed have a
  window of their own: they start without a terminal, get the line their own way, and a `-w` or `--wait` is
  left out. A project on another machine opens the file in a tab of a space there (its own, else the one
  shown, else any), in `vi` when the editor asked for needs a window; with no space there, there is no
  **Open**. Parts and outside services have none either. A file gone since the chart was drawn, or an editor
  that will not start, is said in a note.
- **Explain.** Picking a card shows its kept explanation at once if the card has not changed since, else
  the **Explain** button. That or `e` has Claude explain the card in the background (about 120 words); the
  cards it names light up. It goes on when another card is picked; **Stop** ends it and puts **Explain**
  back. One that failed says "Not explained: …" with why, beside **Try again**, also when you come back to its card (one that never began left no record, so the panel keeps its reason until the next try). Explanations are kept per card until its code or links change: an update that
  leaves a card alone leaves its explanation.
- **Ask.** `a` focuses the field, `↵` or **Ask** sends, `⇧↵` starts a new line, `esc` leaves the field. A
  suggestion fills the field and sends nothing. The details scroll to the question just asked. Answers are listed per card
  (a picked card lists only the questions about it, from any level) and per level (with nothing picked,
  only that level's own). Claude is told which card is picked, with the lines it has on its own level, also when it was picked around another part (`levelWith`), or with nothing picked which part you are in, with its files, the parts
  in it and what is around it. Clicking a finished answer lights the cards it names; again turns them off.
  **Stop** ends one still running, also when its process is gone, as after a restart. One whose process has not begun is called off: a mark
  (`asks/<id>.stop`) that `ask.js` looks for once its record is there keeps it from asking. One without an answer after 31 minutes counts
  as failed, unless its process still runs, as it does after the computer slept. A question whose process has not begun after
  20 seconds says why, from its log. The side panel and a tab on the same chart both list what was asked in either, once it is written down. An answer that
  came while another card was picked leaves a dot on its card until that card is picked. The model button or `m` opens the list of models, and the details with it when they are folded: `↑↓` move, `↵` or a
  click picks, `esc` closes. A question is asked on the model picked (Default: the person's Claude Code
  default, no `--model`), remembered per copy in `localStorage`. An explanation always runs on `sonnet` (or
  `$CHARTROOM_DESCRIBE_MODEL`), whatever the list says.
- **Reply.** **Reply** puts the field on the last answer of a conversation; it is not there while a question in it
  is on its way. The reply is asked with the last three questions and answers it follows, on the model of its answer
  if the list has it, or the one picked for it, which is not remembered. The ×, **Replying**, and another card, level or project
  end it. Without **Reply** a question knows nothing of earlier ones. A conversation stands where its newest question would, by when it was asked and not by when its answer came.
- **A message when it is ready.** A drawing, an explanation or an answer started from the panel gives one message when
  it ends and its chart is not in view (in the side panel, or in the tab shown): "The chart of Tide tables is ready"
  ("is up to date" after an update, and with "320 files have no description yet. Update asks for them." under it when files
  were left out), "Your Claude explained Server", or `Your Claude answered "What does this part do?"`.
  At home, on another chart and behind another tab count as not in view. A chart left in view with the terminal on a machine that does not answer counts for its drawing, which is followed there, not for an explanation or an answer, which it does not show then. One that ended early says so, with why ("The
  chart of Tide tables is not finished"); one the person stopped says nothing. A click opens the chart where it was
  started, in the side panel or in a tab, and on the card or level it is about (the level that holds the card now, when it is on another since), with the answer lit (one about the chart
  itself leaves the level and the card in view as they are): in a tab, first
  the one that has that chart (of this computer, not the same folder on another machine), then one in the space it was started in, then one in this space. With Herdr behind another
  app the message waits until Herdr is in front again. The end of a drawing plays Herdr's `done` sound at once
  (`blocked` when it ended early), unless its sounds are off; explanations and answers are silent. What ends while Herdr
  is closed is told when it opens.
- **Details.** `d` folds them away or back, remembered. Picking a new card with the mouse unfolds them.
  Dragging their edge sizes them, remembered too; folded and back, they keep the size dragged to.
- **Remote project** (a space on another machine): the chart is read there every 15s (no folder watch) and
  the changed check runs there too. Drawing, asking and explaining are off ("Drawing a chart needs the
  project on this computer.", "Asking about a chart needs the project on this computer.").
- **A machine that does not answer** leaves the chart you had in view, under the reason. What you do with that chart goes
  to the machine it is from, not to the terminal's (`placeInView`): `f`, `o`, **Stop**, the changed check and **Update** (`canDrawIn`),
  which nothing offers for a chart of another machine. When **Stop** cannot reach it, a message says so. `f` also opens the chart in view when a project on its own machine was picked. A drawing on this computer
  is followed there to its end (`followDrawing`). Such a chart stays the one of the place it was read for (`leftFrom`): its level and
  card are kept for that place, and the machine without an answer never gets it as its own.
  From home, a card of a machine that does not answer opens its project as you left it, with the reason above it, or, when it was
  not open before, home stays and says why. A chart is kept for home under the machine it was read from (`chartOn`), whatever the
  terminal is on.
- The last 8 places shown come back at the level and card they were left on. One that was left before its chart was in (`isHalfRead`) is not kept: "Looking for a chart…" stands there until it is, also at the end of a first drawing. The same folder on another machine
  is another place (`chartOn` is the machine the chart was read from, `asksOn` the one the questions are for). Each
  place gets its own questions and the explanation of its card again, and what still comes in for the one before is
  dropped, though an explanation asked for there is still made. The questions on screen and the reply begun wait
  in `asksLeft` until you are back, as a question that could not be asked is written nowhere. Asking and
  explaining are off while the place or the chart on screen is on another machine (`isFar`).

## Built from

- **The share folder is the whole repo**: `mods/chartroom/`, `draw/`, `keys.json`, `install.sh`,
  `layout.jq`, `package.json` (dependency `elkjs` 0.9.3) and `bun.lock`.
- `mods/chartroom/mod.json`: `{ "place": "none", "title": "Chartroom", "focusable": true, "version": "1.0.0" }`;
  the version is also `package.json`'s and the newest in `CHANGELOG.md`, and a test keeps the three equal.
- `main.js`: the view (header, trail, strips, body, picker, ask, explain, zoom, pan, keys), in
  three `props` roles. `{button: true}` is the tab bar button: it draws only the button, takes no keys (on
  `"focus"` from `nextCommand()` it runs `pane.go {direction: "down"}`), and is the only copy that acts on
  the command `full` / `chartroom.full`. `{tab: true, space, project, isDirect, focus, selected}` is the full-size tab
  (`isDirect`: made by **Full size**, so it starts on the chart). No props is the side panel (block id `chartroom`).
- `home.js`: home, and going there and back; `home-view.js`: how it looks; `home-model.js`: which projects are cards and
  which are rows, where the arrows go, "2 h ago". What it knows comes from `FIND_HOME` in `find.js`, which reads the
  start of each project's `chart.json` and its `progress.json`, one call per machine, as a chart is read too, so a machine that does not answer holds up only its own: on opening home, when a project or
  a chart joins, and every 5s on a machine that draws. The list goes by folder with accents composed, since macOS hands
  out both forms.
- `model.js` reads `.chartroom/chart.json`, schema `chartroom/chart@1`: `meta` {generatedAt, root, repos
  [{path, head}]}, `project` {name, summary}, `nodes` [{id, parent, label, kind, summary, stats, rev}], `files`
  [{p, n, loc, name, d, rev}], `routes` [{f, m, p, name}], `links` [{a, b, w, labels}], `changes` (only when there are any: [{p, c}],
  `c` "new", "changed", "moved" with `from`, or "gone" with the `name` and part `n` it had); refs are `n:<id>`,
  `f:<path>`, `r:<index>`. `levelOf(chart, focus)` gives the inside cards (child parts plus the focus's own
  files), the outside cards linked to them (`side` "above" when they only use the level, else "below"), and
  one line per pair and direction with a weight and labels. `draw/build.js`'s `chartText` writes the file in
  ASCII alone (`\uXXXX` for the rest), the other fields on the first line, then each part, file, endpoint and
  link on a line of its own (`"nodes":[`, one per line, `],` …, `]}`): still JSON. `readChart` reads it a line
  at a time, and any other JSON (a chart written before, on one line) in one go. Reading also files each link
  under every part one of its ends is in (`linksUnder`), so a level goes through its own links, not all, and
  by which way it goes (`users`, `used`: each end a file, an endpoint taken to its file, or a node).
  `impactOf(chart, ref, { direction })` walks those backwards ("usedBy") or forwards ("uses") from a file, a
  part (its files and those of the parts inside it) or a node, ring by ring: each file or node reached with
  its fewest `steps`, the end it was reached `from` and the link `via`; links in a circle end, and the source is
  not among those reached. A connection your Claude added joins two parts, and the chart cannot tell which files it is
  about: a file goes on through those of its part and the parts around it, and a part reached that way goes on from all
  it holds, which counts as one part and no files. What it holds is only assumed there: a file in it counts when a line of
  its own leads to it, and one assumed for two parts, one inside the other, for the inner one, which leaves out fewer lines. One that leads back to the part of the source goes on from there too, without counting that part (`passed`). It gathers what it reaches by part (`groups`), as a file shows on any level as its
  part's card except inside that part, so `impactOn(chart, level, impact)` goes through parts, not files: the
  cards with their fewest steps and affected files, the source's cards, the lines towards the source, what has
  no card on the level by part (`elsewhere`), and `counts` (parts at the deepest, and files). On 20,000 files,
  in Herdr's QuickJS: 13 ms for the walk from the most used file, under 1 ms to place it on a level.
  `impactOn` also keeps per card the file nearest the source (`ref`) and what it holds that is reached, and
  takes `steps` to keep only what is that near (Direct only). `impactChain(chart, impact, ref)` names the
  shortest chain back to the source from `from`. `impactSection(chart, level, impact, { directOnly })` gives
  the details' section: title, counts, groups by steps with each row's files, chain and what carries it
  (`labels`, or `names` on older charts) or the card it comes through, `elsewhere` with where each part is,
  and `tests` apart. The panel keeps each placing and section per walk, level and Direct only.
- `conversations.js`, pure: `conversationsOf` (questions grouped by the first one they go back to) and `answerToReplyTo`,
  used by the panel and by `ask.js`. Each question is a direct child of the details' list, as `scroll_to_item` reaches
  no deeper, so the list has no `gap` and its children carry their own margins.
- `lookout.js`: `waitFor` puts what was started on a list (`chartroom.waiting`), and every 3s, only while something is
  on it, one `FIND_ENDED` looks at all of it. The button's copy does this, as it is there with the panel closed; in a layout
  without the button every panel does. Whoever takes one off the list says it, so there is one message. All copies share the
  module, so `copies` holds the open panels to tell which charts are in view. A click hands its `chartroom.goal` to the
  panel or tab, which takes it within 10s. `ready.js`, pure: the list, `outcomeOf` (what became of one: the record must be
  newer than the start, and 20s without one is a start that failed) and `messageFor` (the words).
- `layout.js`: `elkLevel` (bands 0/1/2, card sizes per direction) and `fromElk` (zoom, centering, band
  labels, whose place `stepAside` in `band-labels.js` finds once per layout, at 100%); `layOut` is the plain fallback (rows of 132–240 × 52px cards, curved lines with arrowheads).
- `fit.js`, pure: `wholeFit` (the zoom and pan that show a level whole) and `leastZoom` (how far out it may go), from its
  size at 100% (`levelAtOne` in `viewport.js`).
- `draw/changes.js`, pure: `changesSince` compares the hashes of the last finished drawing with those of the scan. `state.json`
  keeps them as `drawn`, also through drawings that end early, and takes the new ones only once `chart.json` is written; a
  state of 1.4.0 or older has the hashes of what it described. Empty files never count as moved. `model.js` counts the changes under
  each part while it reads the chart, in its slices. `changes-model.js`, pure: the words per card and the list per level,
  each made once; `changes.js`: on, off and the click on a row; `changes-details.js`: the list and the button.
- `steps-model.js`, pure: the steps `back` and `ahead`, each a level, the card picked there, the zoom, the pan, and the layout
  and size they are for. `showLevel` in `levels.js` is the one way to another level, so it takes them all down; `travel` goes
  over them. `stepsOn` keeps those a new chart still has. `isSeen` says that the chart was on screen
  other than on the way to the card of a message, whose jump is a step only then.
- `card-names.js`, pure: `nameOn` (a card's name in one or two lines, by the letter widths in `letters.js`, worked out
  once per card). `sizeOf` in `layout.js` takes the card's height from it, so ELK leaves the room, and `fromElk` hands
  the lines to the panel and the picture.
- `dive.js` moves the chart's own zoom and pan on the way in and out: Herdr animates `opacity`, `width`,
  `height`, `left` and `top`, and has no scale. Each draw works out where the card should be at that very
  moment, so a slow draw means fewer steps, not a longer way. To keep a step light and steady:
  - it is one draw: the heading growing and cards passing under the pointer ask for none of their own;
  - the lines stay as they were built, and Herdr stretches them (see `line-building.js`); only the cards in
    sight are drawn (`laidInSight`), as on every level of more than 60 cards;
  - the chart stands at a set height instead of under the heading, whose measured height is one draw behind.

  A step takes about 7 ms on a level of 24 cards and 12 ms on one of 60. `dive-model.js`, pure: `nearZoom` (how
  near a card is brought), `cameraAt` (the zoom and the card's place at a share of the way) and `inSight`.
- `picture.js`, pure: `pictureOf` (and `pictureInSlices`) writes a level as an SVG from the same layout (`fromElk` at
  100%), and from what the panel itself decides about a card and a line: `groundOf`, `wordsOn` and `isPill` in
  `cards.js`, `litOn` and `impactFor` in `chart.js`, `rounded` in `lines.js`. A change there changes both. It takes the
  icons in as symbols. A text is cut by letter widths (`letters.js`: Latin, Cyrillic and Greek as measured, any other letter a full em), as nobody knows the font it will be read in; an endpoint's path by the one width of the code font (`fittedCode`). A text goes on to the next line at a space, or between two Chinese or Japanese letters (`piecesOf`), never before a mark such as `。`; the cards in the panel do the same.
  `saving.js`: the folder, the name, the mark (`data-chartroom` in the SVG, the camera model in the PNG) and the message.
  600 cards with 1800 lines make 776 KB. `liveLevelOf` (and `liveLevelInSlices`) writes a level for the web page: without heading
  or icons, and with a number on each card (`data-card`) and line (`data-line`).
- `page.js`, pure: `partsWithLevel` (every part that opens, also one in a ring), `pageWords` (what goes in), `cardNumbers` (one number
  per card for the whole page), `listedLevelOf` and `pageOf` (and `pageInSlices`): the first level in place, the others in
  `<template>`s, what the details say as JSON, and the script and styles of `draw/page/`. A content policy with a nonce made per
  page lets in only those two and no request. All text goes through `escaped`, or `clean` and `\u003c` in the JSON, and
  `chart.meta` gives only its date: it holds the project's folder and commits.
- `draw/page/view.js` is a module that starts itself only in a browser, so the tests import its sums (the zoom, what stays in view, the
  level of an address). It makes elements and never writes HTML.
- `page-saving.js`: the question, `batchesOf` (levels for ELK, six at a time and under 42 KiB, or one; when a run for several fails, each gets a run of its own), the levels one by one, and
  `partsOf`. `saving-view.js`: its two strips and the menu. A chart of 855 files on 37 levels makes 2 MB in a few seconds.
- `line-building.js` builds the lines after the draw that asks for them, in slices, in three layers: all, the lit ones, and
  those of the card under the pointer. Their points and rings are in percent of the level (`inShares` and `ringBoxes` in
  `lines.js`), so Herdr stretches them while the level zooms, glides or dives; at rest they are built again for that zoom.
  `line-views.js`: the nested views they are drawn in, each with at most 200 lines and 1200 points.
- `chart.js`: `chartView` (cards; the lines' views; bands), `detailsView` (the details). `asking-view.js`: the explanation, the answers, the wait and the question
  box (`TextView.markdown`, `Textarea`). `answer-text.js`, pure: `withHeadings` writes a bold title of an answer ("**How
  it works:**") as a heading when it is shown, as Herdr's own font, Geist, comes in one weight and bold does not show. In a `Textarea` `↵` adds a line before it submits, so `ASK_KEYS` binds
  it to asking, in the box's own key context. `search-box.js`: `searchBox` (the header's box, its field with
  `SEARCH_KEYS`, and the dropdown). `dropdown.js`: `dropdownFrame` (the frame the dropdowns share) and `waysList` (the menus beside Update and the save button). `keys-model.js`: `keyColumns` (every key with what it does and whether it does
  anything now, from `keyState` in `keys.js`); `keys-view.js`: the `?`, its list, back and forward, and the notes. `drawing-screen.js`: the screens of a project without a chart, a first drawing, one that ended early and
  the card before a big one, with their sums in `drawing-model.js`, pure (steps, share, time left, how many cards fit).
  `drawing.js`: the update strip, changed strip,
  `drawMenu` and `DRAW_WAYS` (the menu beside Update), `againStrip`, `endedWords`. `projects.js`: the picker's rows and dropdown, its projects grouped by `pickerItems` (in
  `model.js`, beside `projectsOf`).
  `models.js`: `MODELS` (Default, then the Opus and Sonnet versions by full name), `isModelName`,
  `modelLabel`; draw/ask.js
  reads it too. `search.js`: `searchIndexOf(chart)` (every part, outside service, file and endpoint with its level and
  lowercased words, made once per chart when the search opens) and `searchChart(index, query)` (the best
  20, kept while looking rather than sorting every match).
- `find.js`: shell snippets run as `exec("sh", ["-c", SNIPPET, name, ...args], { on })`. `FIND_MAP` (chart,
  progress, log tail, whether a drawing runs), `FIND_CHARTS` (which folders have a chart), `COUNT_FILES`, `START_DRAW` /
  `STOP_DRAW` (`nohup bun draw.js <folder> [--update | --fresh]`, and kill), `START_ASK` / `STOP_ASK` / `FIND_ASKS` /
  `FIND_EXPLAIN`, `FIND_ENDED` (of each project and record: whether a drawing runs, the record, the log's end, the chart's name), `FIND_EDITOR` (what the login shell sets, once the file is there), `FREE_PICTURE` (the first name that is free or its own), `PUT_PAGE` (joins the parts of a web page and moves it to such a name; `MAKE_PARTS_FOLDER` and `DROP_PARTS` around it), `MAKE_PNG` (3 without `sips`), `SHOW_FILE`, and `CHANGED` (commits past the charted heads, uncommitted files that differ from what was drawn), and `CALL_OFF` (the mark of a question stopped before it began). The end of a log leaves out what Bun writes around an error (`LOG_END`).
- `editor.js`, pure: `editorFrom` (the editor asked for), `editorArgv` (the command, through `sh` so that an
  editor's own options and quotes count) and `placeFor` (where it opens). `editing.js` runs them.
- From `"herdr"`: `appHome, exec, focused, home, layout, nextCommand, notify, panes, pickFolder, playSound, props, readTextFile,
  run, setShared, settings, shared, spaces, theme, watchFolder, window, writeTextFile`. Commands: `tab.new {space, name: "Chartroom", mod: "chartroom",
  props}`, `tab.new {space, name, folder, argv}`, `terminal.open {place, name, folder, argv}`, `tab.select`, `space.select`, `layout.show {id: "chartroom"}`, `layout.hide {id: "chartroom"}`, `pane.focus`, `pane.go`.
  `watchFolder(<folder>/.chartroom)` reads again on changes to `chart.json`, `progress.json` or `pid`.
  `shared`, one for all copies, keeps `chartroom.charts` (the last 30 charts opened: folder, machine, name, summary,
  files, date), `chartroom.opened` (the button tells an open tab that it was opened again), `chartroom.picture` (the
  picture saved last, for the click on its message), `chartroom.waiting` (what is on its way, also through a restart),
  `chartroom.targets` (what the last 20 messages open, by number) and `chartroom.goal` (the one clicked last)
  and `chartroom.changesHidden` (whether what is new is turned off).
  `localStorage`, one per copy, keeps `pinned`, `picked`, `detailsFolded`, `detailsWidth` and `detailsHeight`.
- Programs: `sh`, `bun`, `git`, `ps`, `kill`, `claude`. The `draw/` pipeline, `bun draw/draw.js <folder>
  [--update | --fresh | --count]`: **scan** (no Claude; `git ls-files`, imports resolved for JS/TS, Python, Go, PHP, Java,
  Kotlin, Rust and Dart (a `package:` URI through the package each `pubspec.yaml` names); for C#, names
  in scope: every type by its full name, and each capitalized name a file writes (dotted names whole,
  none on comment lines) looked up under its namespace and those it is inside, its usings, the global
  usings of its `.csproj` folder (`global using` and `<Using Include>`), then the global namespace, a name in an attribute first with `Attribute` behind it
  (`[Audited]`), then as it is,
  leading to the files that define it other than itself (when more projects define it: its own `.csproj`'s, then those of one it has a
  `ProjectReference` to, then the nearest folder's); a using of no project namespace is a package
  by its first two parts, `System` none; for Ruby, `require_relative` from the file's folder and
  `require` below a `lib/`, `spec/` or `test/` of the repo, else a package by its first part (Ruby's
  own none); in a Rails app (a folder with `config/application.rb`) names in scope too: each folder
  under `app/` (and its `concerns/`) and `lib/` is a root, a file defines its path below it camelized
  (`app/services/orders/checkout_service.rb` is `Orders::CheckoutService`), and a name is looked up
  in each class or module the file opens, innermost first, then at the top (`::Order` only there), in the file's own app before another one; the names a file only
  opens again (`module Admin`) count as no use, and each association (`has_many`, `has_one`,
  `belongs_to`, `has_and_belongs_to_many`) names a class too: its `class_name:`, else its symbol
  camelized, made singular first for the plural kinds (`:line_items` is `LineItem`), `polymorphic:`
  ones none, and so does the `class:` of a factory; for Elixir, each `alias`, `import`, `use` and
  `require` leads to the file that defines the module, and each module name a file writes is looked up
  whole, a short one through its alias (`alias A.B.{C, D}`, `as:`, a nested module's own), a Phoenix
  controller under the module of the `scope` it is written in, after those of the scopes around that, with names in `#` comments, `@moduledoc` and `@doc`
  left out; a module the project does not define is a package by its first part, Elixir's own and
  those under the project's own first parts none; for Swift, each folder under a `Package.swift`'s
  `Sources/` and `Tests/` is a module (else the repo is one, as an Xcode app is), each top-level type
  is kept under its module (`private` and `fileprivate` ones left out), and a name is looked up in the
  file's own module, the project's modules it imports, then in full, so `extension Order` uses
  `Order`; an import of no project module and none of Apple's is a package; for Java and Kotlin, names
  in scope beside their imports: each capitalized name a file writes, or one written in full
  (`com.shop.billing.Invoice`), is looked up as Java does: a name one of its imports names is left to
  that import, then its own package, the packages of its wildcard imports, then in full; a wildcard
  import links only to the files whose types the file writes, or to every file of its package when it
  writes none of them (a Kotlin file may import a package only for its functions); for PHP, names in
  scope beside each `use`: a class name a file writes (none in a string, a comment or the page around the
  code) in its own namespace alone, `Models\Post` through a `use App\Models`, `\App\Models\Post` in full
  (`php-names.js`); in all of these a name the file itself defines leads nowhere, and one that more files define to the nearest
  folder's when more files do (`nearest` in `paths.js`), save the parts of a C# or Ruby class in one project or app; C#, Ruby, Elixir, Swift,
  Java and Kotlin are read for names without their comments and the words of their texts, with the code in `#{…}`, `\(…)` or `${…}`
  (`code-only.js`); for Go, an import leads to the module of the repository with the longest matching name, a
  `replace … => ../shared` first and the file's own next, and names in scope: a name a file uses that another
  file of its folder and package declares at the top (`go-names.js`), not one it gives a variable or parameter
  itself, a field, a key or a method, and one that only a `_test.go` file declares for tests alone; in JS/TS,
  `@/`, `~/`, `#/` and `$lib` that no `tsconfig.json` names lead into the app the file is in (the nearest
  folder with a `package.json` or a config of Vite, Nuxt, SvelteKit, Astro, Next, Vue or webpack, then those
  around it): its `src/`, itself or its `app/`, and `src/lib/` for `$lib`, else to nothing; for Python, a relative import leads to
  exactly the file it names, another to the nearest file of that name (first below a folder around the importing file), a
  bare name only to a file in a folder around it or in a `src` there (not in a package, which is a folder with an `__init__.py` that some
  file imports as one, except the top of the repository; in a folder without one that a file other than a test takes a module from by its full
  name, `app.core.config`, not to a file named after a module of Python itself or after a package, which that file or one without such a file
  near it imports, `outsideNames`), and each name after `import` to the module it names,
  else to the package; JS/TS is read without its comments
  (`js-comments.js`, which leaves every line its number), save the `import("./types")` of a type in a doc comment, and without
  the words of a template string that is no address (`js-samples.js`; the code in `${…}` stays); its
  routers are `app`, `router` and the like, and whatever a file makes with `Router()`, `express()`, `fastify()`,
  `new Hono()` or `require("express-promise-router")()`, each under the path it is made with (Koa's `prefix`, Hono's `basePath()`) and
  every path it is mounted at (`mounts.js`), in its own file too, by the name it has there (`import { router as orders }`,
  `const { orders } = require(…)`, `orders.router`), through the files that pass it on, or with `require` in place, as Koa's `orders.routes()`,
  as a call to a function that returns the router it makes (`ordersRouter(db)`, `routersGiven`), after a `basePath()` in the same chain of Hono, or as a
  Fastify plugin written in place (`app.register(async (api) => {…}, { prefix })`, `isInPlace`), on a router that is
  mounted itself too, in FastAPI and Flask as well, where a route has the path of the router it is written on also when another file makes that
  (`from app.orders import bp`), and Flask's `register_blueprint(url_prefix=…)` replaces the blueprint's own; without a path (`router.use(orders)`) and beside other handlers
  (`app.use("/orders", auth, orders, onError)`) only what is known to be made as a router counts, save the last after a path, which may be a guess
  (`mustBeRouter`, `isMade`); a mount in a test counts only when there is no other; their calls are followed along a chain
  (`router.route("/").get(all).post(create)`, `new Hono().get(…).post(…)`, `js-routers.js`); Python, Go and PHP are read without their
  comments too (`comments.js`), save Symfony's `@Route` in a doc comment, and Python without its docstrings and other texts of more lines; a Go route
  stands under the `Group("/orders")` or gorilla's `PathPrefix("/orders").Subrouter()` it is made on, within one function or on a field such as
  `s.api`, and under each chi `Route("/orders", func(r chi.Router) {…})` it is written in, a `HandleFunc` has the methods of its `.Methods(…)`, and what is
  called on the result of another call (`client.R().Get("/orders")`) is a route only with a handler after its path (`go-routes.js`); what is joined to a path
  (`"/orders/" + id`) counts as a variable part, as in a template, and in Python as in JS/TS (`address.js`); a base before the path
  (`API_URL + "/orders"`) and a variable right after a name (`/orders${query}`) are left out; a `fetch` that names no method is a
  GET, and one whose method can come from a variable any; `http` from `msw` asks for nothing; web requests matched to the endpoints that answer them,
  a variable part to a parameter before a fixed part (`/orders/${id}` is `/orders/:id`, not `/orders/stats`), two that answer equally well to neither,
  and to an endpoint in the file of a test (`isTestPath`: a mock server, a handler's test) only when no other answers (`endpoints.js`),
  a Rails app's (a folder with `config/application.rb`) read from its `config/routes.rb`: verbs and `match ... via:` with
  `to:` or `=>`, `root`, `resources` (`index` to `destroy`, `update` as `PATCH` and `PUT`) and `resource` (no `index`,
  no `:id`) with `only:`, `except:`, `controller:`, `path:` and `param:`, nested under `/orders/:order_id`, with
  `member` and `collection`, inside `namespace` and `scope` (a path: all names and texts before the options, `scope :api, :v1`; a `module:`), each block
  with `do … end` or in braces, on one line too, with options, a hash of them or a lambda on the lines below too (`rails-statements.js`), `module:` on `resources` as on
  `scope`, and the routes of a `concern` only where `concerns` names it, as if they were drawn there; each is an endpoint of its controller
  under `app/controllers/` at its action's `def` (the file's first line without one), or of `config/routes.rb` when the
  controller has no file, and `config/routes.rb` links to each controller by its class name; each `mount` (`=> "/path"`,
  `at:`) is an `ANY` endpoint of `config/routes.rb` that answers a request under its path when no other endpoint does;
  each `draw(:name)` reads `config/routes/<name>.rb` in its place, under the `namespace` or `scope` path and module
  around it and inside the `resources` or `resource` block around it, whose `member`, `collection`, `on:` and bare
  actions (`get :preview`) then reach its controller (a draw in a drawn file looks in `config/routes/` too), the drawing file links to the drawn one, and the
  drawn file to its controllers; a file there that nothing draws has no routes; left out: `node_modules`,
  `vendor`, `dist` and the like, `build`, `out` and the like where git does not know the folder,
  `.min.js`, `.map` and lockfiles, what is not text, and what may not be read or is gone by then: a file, a folder or a settings
  file, or one of several repositories that git cannot read, each with a line in `draw.log`. A project's own `.d.ts` files are read: an
  import leads to one only where no code file answers it, so `../types` reaches `types/index.d.ts`, while
  `./thing` with `thing.js` beside `thing.d.ts` reaches `thing.js`; and the programs a file runs, by the
  name written in the call: `spawn`, `execFile`, `execa`, `Bun.spawn`, `exec("git", [...])`, a bare `exec`
  or `execSync` command line and `$\`...\`` in JS/TS, `subprocess` and `os.system` in Python,
  `exec.Command` in Go, `Command::new` in Rust, `ProcessBuilder` and `Runtime.exec` in Java and Kotlin,
  `shell_exec` and the like in PHP; lowercase names only, at most 20, none in a comment or running on into
  a path, and no shells, runtimes, package managers or everyday shell tools), **parts** (one `claude -p`
  with Read, Grep, Glob; it is shown the packages, addresses and programs the code uses, with how many files
  use each, and names each outside service with the `packages`, `hosts` and `programs` that show it, so a
  tool the code runs, such as git, is named on every drawing), **describe** (batches of at most 40 files of one part, 4 at once, no tools, model `sonnet` or
  `$CHARTROOM_DESCRIBE_MODEL`; each file as a digest: its first comment, every name it defines and every test
  it holds by title, up to 60 each, what it uses, the programs it runs, how many use it, its endpoints, and its first 24 lines
  past the imports; the prompt says to describe the file as a whole, only as far as the code and the facts
  shown say, and to leave out what a file's name, folder, or a parameter's name only suggests; an update asks about the
  files that changed and those with an endpoint that has no description, as another file can change its path; a file that
  is gone by then is left out of the chart),
  **build** (a file is linked to an outside service by a package it imports (`import`), an address it
  calls (`http`) or a program it runs (`run`); a service named before programs were read has none; a part with no files
  in it or in a part inside it is left out, once a chart has said what was removed from it). It
  writes `.chartroom/{chart,state,progress}.json`, `uncommitted`, `pid`, `draw.log` and a `.gitignore` of `*`.
  `claude.js` runs `claude -p --output-format json --no-session-persistence --strict-mcp-config
  --setting-sources "" --tools … --json-schema …`. `ask.js <folder> <id> <json>` writes
  `.chartroom/asks/<id>.json` (or `explains/<hash>.json` for an explanation, model `sonnet`), status asking
  then done, failed or stopped, with the `model` it was asked on, `answer`, up to 8 `cards` and the card's
  `rev`. A question's `model` (in its JSON) must be one `models.js` lists or a full name (`claude-…`), or the
  answer fails saying so. A reply's `follows` is the id of the answer before it, which `ask.js` reads from the same
  folder, up to three back; it fails when that answer is gone. Kept are the newest 8 conversations per card and per level and
  about 200 questions in all, a conversation always whole. `lay.js '<levels json>'` runs ELK
  (layered, partitioned by band, orthogonal edges, fixed-side ports) and prints `{layouts}`. ELK packs groups of cards without a line
  between them as it likes, also a card of one band beside those of another. When that happens, the joined cards are laid out once more as one group, and
  `loose-cards.js` puts those without a line in a grid within their own band, past every line; it makes the band wider when the grid needs it. In a
  narrow panel they go above the first band's other cards and below the last one's, so the level gets no wider.
- `keys.json`: `"global": { "cmd-alt-f": "chartroom.full", "cmd-alt-shift-f": "layout.toggle:chartroom" }`.
- `install.sh [layout]` needs `jq`, `bun` and `herdr-app` (from the PATH, else `~/.local/bin`, which a new
  macOS terminal does not search), each missing one named with where to get it, and warns when `claude` is
  not on the PATH. It picks the layout first (the shown one, or the one named): one of Herdr's own
  (`layout:<name>` in `installed.json`) is swapped for a copy, `<name>-chart`, made with `layout.clone`
  (which shows it) or, when an earlier install made it, shown with `layout.switch`; both need the app open,
  so with it closed it changes nothing and says to open the app. Then it symlinks
  `~/.config/herdr-app/mods/chartroom` to the checkout's `mods/chartroom`, runs `bun install
  --frozen-lockfile`, merges the keys (free keys added, keys still on `chartroom.*` or
  `layout.toggle:chartroom` moved, any other binding left alone, the person's file kept as a backup, none
  when it makes the file), runs `layout.jq` on the layout, and ends with `herdr-app check`. It tries
  `layout.jq` on the layout before anything else, so one that cannot take the Chartroom (a root with no
  id) changes nothing, not even a copy. A root that is not a row (Herdr's own `terminals` and `win98` are
  columns) is made one: the root keeps the layout's settings and look (`titlebar`, `traffic_lights`,
  `theme`, `background`, `padding` and the like), and the window it held moves into its first child,
  `chartroom-wrap` (weight 1), with `type`, `children`, `gap`, `divider`, `resizable`, `active`, `header`,
  `content` and `window_drag`. A row root is left as it was. It appends the panel `{id: "chartroom", hidden: true,
  size: {px: 460}, min: 340, max: 600, content: {mod: "chartroom"}}`, and wraps the tab bar (the block called
  `tabs`, else the first block drawn by Herdr's `tabs` or `terminals-bar` mod; one only) in a `tabs-row` row
  (not resizable): the tabs at weight 1, then `{id: "chartroom-button", size: {px: 108},
  window_drag: true, content: {mod: "chartroom", props: {button: true}}}`. Where the Quarterdeck's panel or
  button is there already, each goes just before it.

## Watch out

- **The mod alone does not work.** `script()` finds the checkout with `pwd -P` of
  `<appHome>/mods/chartroom` and runs `<checkout>/draw/*.js` with `bun`, so the mod folder must be a
  symlink into the checkout, as `install.sh` makes it. `draw/ask.js` also imports `model.js` and `find.js`
  from the mod.
- Herdr does not hot-reload a mod through that symlink: restart the app after changing or switching the
  checkout.
- Herdr replaces its own layouts (main, terminals, win98; `layout:<name>` in `installed.json`) on every
  start. `install.sh` puts the Chartroom into a copy of one, `<name>-chart`, which needs the app open.
- Herdr hands `<mod>.<command>` only to copies that are shown, so a message's click goes to the button (`chartroom.ready-<number>`).
  Without the button a panel in view takes it, and with the panel closed the click only shows the panel (`layout.show`).
- `window()` is null in a check, and its `active` says whether Herdr is in front.
- Only the button copy acts on `chartroom.full` and `chartroom.picture` (the click on a saved picture's message): a layout without a tab bar the install can find gets the
  panel and no button, and ⌥⌘F does nothing there (`f` in the panel still opens full size). `install.sh`
  then prints the button's block, to put at the end of the tab bar's row by hand.
- Icons come from `mods/workspace-chrome/*.svg`: the app draws no asset reached through the symlink.
- Colors come only from `theme()` names, so it follows any theme, light or dark. Accent tints append an
  alpha to `#rrggbb`; an accent that already has an alpha makes those fills solid.
- `sips`, which makes the PNG, reads an SVG its own way: a color of eight digits (`#rrggbbaa`) comes out black, so
  a picture writes `fill-opacity`; a list of fonts loses its bold, so `MAKE_PNG` names one; and it knows `font-weight="600"`,
  not `bold`.
- Herdr reads and writes a file whole, reads at most 1 MiB, and replaces one only when handed what it holds. A web page can be
  larger, so it goes in parts to a folder of its own under the temporary one, and `PUT_PAGE` puts it in place in one move.
- WebKit crashes on U+2028 or U+2029 in the text of an SVG, so `clean` in `picture.js` takes them out of pictures and pages.
- `on_size_change` sizes, the pointer's `position` and `local_position`, and the wheel's `delta` are in app-zoomed units: divide by
  `settings().zoom` (`unzoomed`, `unzoomedPoint`).
- Herdr runs mods on QuickJS and interrupts a render that takes longer than about 50 ms ("This view could not
  be re-rendered"), and any script that runs on for some hundreds of milliseconds (a module's top level or
  `init` between 400 and 800 ms). So the work a chart's size drives runs in slices (`model.js`: a generator
  yields once it has run 20 ms, `inSlices` gives Herdr the turn between slices with `cx.timer.after(0)`, and
  bun and the tests run the same steps straight through): reading the chart, each level, the search index.
  A chart read is parsed and indexed in the read's task, while the chart before stays on screen. So are the
  level in view and those the steps need (`levelsToCheck`), with a turn after each and looked up again until
  none is left, as you may have moved meanwhile. Then the new chart is shown, and its search index made. Measured in QuickJS on a 20,000-file chart (12 MB,
  64,000 links): reading 398 ms in 20 slices, none over 21 ms; the top level 52 ms in 3, a part 16 ms, an
  area 1 ms (33 ms when every level went through every link). On 60,000 files (36 MB, 192,000 links) the
  slices stay at 20 ms. A move to another level (`showLevel`: in, up, the trail, a search result) shows it at
  once when it is worked out, else works it out in slices first, the level shown staying until then. The
  plain layout, for a level ELK cannot take, is worked out in a task, as ELK's is, never in a render: a level of
  800 cards and 2400 lines takes about 25 ms to lay out.
- Handing Herdr a path (`window.paint_path`) takes about 4 µs for each of its points on every draw, also when the path was
  built before: the rings of 200 lines took 18 ms. So lines are drawn in nested views (`cx.new`), which Herdr draws
  again only when their own props or the theme change, each with a time limit of its own. `cx.new` throws in a render, so
  the task that builds the lines makes them.
- A card takes about 0.17 ms to draw, 0.12 ms with only its icon and name, and 0.05 ms as an empty box. So of the cards in sight,
  over 150 show only their icon and name, and over 250 only the box, with the summary still in the tooltip
  (`MOST_WORDY` and `MOST_NAMED` in `chart.js`). In `herdr-app check` a level of 150 cards takes about 25 ms, and one of 600 with
  all of them in sight about 30 ms. In the window a draw of 600 cards and 1200 lines takes 1 to 8 ms while you zoom or drag.
- A row of "Uses" or "Used by" takes about 0.03 ms to draw, so with 800 of them the draw after a pick took over 30 ms. A list of more
  than 60 (`MOST_ROWS` in `ui-kit.js`) is a `v_virtual_list`, which draws only the rows in sight: with 800
  that draw takes about 10 ms. Such a list needs a height of its own, so it cannot scroll along with the details; its box keeps the wheel to itself.
- `exec` returns at most 8 MiB. A chart up to 7 MiB comes with `FIND_MAP`; a bigger one, in parts of 7 MiB
  (`READ_PART`, through `dd`), and only when its stamp (size and when it was written) changed since the last
  read. A part whose stamp is not the first part's means the chart was written again while it was read: it
  is read again after. `lay.js` gets its levels as one text of at most 400 KiB (`MAX_LAY`), else the
  plain layout, cut up over arguments (`text-parts.js`), as Linux takes none of 128 KiB or more. A level that fails in a call with others
  gets one by itself when it is opened. Up to 12 levels one click away are laid out ahead, each under 100 KiB: worked out in slices
  in a task, then laid out by ELK together; a later run, another chart or another level shown stops it.
  A layout that is done once its project was left is kept for when you come back, and moves nothing on screen (`isOnLevel`):
  a project without a chart, or one still being read, keeps the version of the chart before it.
  `levelOf` keeps each level per chart, so going to one laid out ahead does not work it out again. Without
  `elkjs`, every level gets the plain layout, with a note saying why.
- How true the descriptions are is measured by hand with `bun scripts/check-descriptions.js [--sample 10]
  [--compare] <folder>...`: a fixed sample of each folder's files unchanged since their drawing is described
  again as a drawing does now, and `claude-opus-5-5` judges each against the whole file (right, partly, wrong,
  with a reason); `--compare` judges the chart's own descriptions of the same files too. It runs on the
  person's Claude, so no test runs it. On 50 files of five projects, descriptions from the first 24 lines and
  12 names came out 86–88% right, 10–12% partly and 2% wrong; with the digest above, 92–94% right, 4–8% partly
  and 0–2% wrong over two runs. What is left as partly is mostly a big file one sentence cannot cover.
- Polls: the chart is read again every 15s (`READ_MS`) while remote, chartless, drawing or failed; the
  changed check every 30s; answers and explanations every 1.5s while they run. Limits: none on how many code
  files a scan reads or how big they are (a file that is not text is left out); a 15-minute timeout and one
  retry per Claude call; answers: `ask.js` keeps the newest 8 per card and per level, 200 in all, and the
  panel reads 200 and shows 8. On a synthetic 60,000-file project with a stand-in for Claude, the scan and
  the build take about 20 s and 1.1 GB; the scan alone reads 20,000 files with 64,000 links in 2.2 s. A
  file's routes and requests are numbered by halving its line starts, counted once: 5 MB of code reads in
  about 45 ms in every language.
- A drawing runs detached and its `pid` file is the lock. It counts as running only while that pid lives and
  `ps` shows `draw/draw.js`, so a stale pid is never taken for one. The home folder is refused. `bun` must
  be on the PATH the Herdr app runs programs with.
- `localStorage` is per copy: a new tab starts without a pin and charts its `project` prop, while a copy
  pinned before keeps its pin over the prop.
- `herdr-app check` writes `gpui-kit.d.ts` and `jsconfig.json` into the mod folder; keep them out of git.

## Done when

- `bun test` passes, and `herdr-app check ~/.config/herdr-app/mods/chartroom` loads the mod.
- The mod folder is a symlink to the checkout and `keys.json` binds ⌥⌘F and ⌥⇧⌘F; a second `install.sh`
  leaves `keys.json` and the layout as they were.
- The button sits at the right end of the tab bar. A click opens a "Chartroom" tab on "Your charts" and lights the
  button; another goes back to the tab before, and the next one shows "Your charts" again. There, `↵` opens the chart
  you had open last where you left it. ⌥⇧⌘F shows the 460px panel; `esc` hides it.
- In a project without a chart, **Draw the chart** shows the four steps with a rising percentage, then
  `.chartroom/chart.json` appears with `"schema":"chartroom/chart@1"` next to a `.gitignore` of `*`.
- The top level shows "Used by", "Parts" and "Uses" bands joined by right-angled lines. Double-clicking a
  card with a chevron goes inside; the trail and `⌫` go back up. Clicking the card picked, or the chart
  around the cards, puts it down and shows the level's details.
- After `/` and a result in another part, `b` shows the level before with its card picked, zoomed and placed as it was, and
  `⇧B` the result again. In the `?` list both are dimmed while there is nowhere to go, and after switching to another project.
- The wheel zooms around the pointer and the % label follows. On a level that runs off the bottom `0` shows all of it, and
  `0` again its width; from the whole level the wheel zooms in on the card under the pointer.
- `c` asks for a folder and leaves an SVG and a PNG there with the cards, lines and colors of the panel; a second time
  replaces them, and a click on the message shows them in Finder.
- `⇧C`, **Save** and a folder leave one HTML file there. Opened from disk in Safari, Chrome and Firefox, with the network off, every
  level can be reached by mouse, by keyboard and on a phone, and nothing shows in the console. A second time replaces it.
- `i` on a card picked lights what depends on it: on the tide tables, picking `db.ts` inside Server and
  pressing `i` frames Server as the source and lights Website (2 steps) and Jobs (2 steps) with the lines
  from them to Server; Mail and the database dim. Inside Website › Pages both pages show 3, the kit 2.
- `e` on a card shows "Explained by your Claude", then the text. Picking another card and coming back shows
  it again without asking, and so does an update that changed a file in another part.
- `o` on a file card opens it in your editor on the right, and a click on `GET /tides/:port` in the details of
  the tide tables' `tides.ts` opens it at line 4. With `$VISUAL` and `$EDITOR` unset, that is `vi`.
- While an answer or an explanation is on its way its place breathes, and so does its card on the chart, also
  with another card picked; when it comes then, the card carries a dot until it is picked.
- Closing the panel during a drawing gives one message when it is done, and a click opens that chart. With the chart in
  view there is none. Two projects drawn at once give one message each, with their own name. A question asked before going
  to another project gives a message whose click comes back to the card with its answer lit.
- `⇧↵` starts a new line in the question box and `↵` asks. A suggestion only fills it.
- A question asked with a card picked is listed only on that card; with nothing picked, only that level's
  questions show. Clicking an answer lights its cards.
- **Reply** under "What does this part do?" and then "and what uses it most?" gets an answer about that part, under the
  first one in the same card. Picking another card before asking puts "About <card>" back in the box.
- After a commit, the "The code moved on since this chart" strip appears within 30s, and **Update the
  chart** starts an update.
- `⇧U` shows "Draw Chartroom again from scratch?" with the files, calls and time; `esc` drops it. **Draw
  again** shows "Drawing from scratch · Reading the code" over the chart, which stays until the new one
  is written.
- After an update with a file added, one changed, one moved and one deleted, the first three say so on their cards and the
  parts above count them, and the details list all four. `w` brings the plain chart back, also after a restart and in
  another project; `w` again shows it.
- `/`, part of a file's name and `↵` show that file picked on its part's level with its lines lit; a route
  such as `GET /ports` finds the file that answers it.
- The picker lists every space's project under "Spaces", each saying "Charted" or "No chart". Switching
  between a light and a dark theme recolors everything.
