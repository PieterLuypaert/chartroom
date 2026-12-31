# Changelog

What changed in each release of the Chartroom. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `⇧C`, or the arrow beside the save button, saves the whole chart as a web page: one HTML file that opens in any browser, on a phone and without a network. In it you go inside a part and up again, zoom, drag, and pick a card to light its lines and read what it does, in your theme's colors. It says what goes in before it is saved: names, paths, endpoints, descriptions and what uses what, and no other code, explanations or answers. Saving it again replaces it.
- `b`, or `←` beside the `?`, goes back to the level and the card you looked at before, zoomed and placed as you left it, and `⇧B` or `→` goes forward again. A search result, a row in the details, going inside and going up all count as a step. `⌫` still goes up a level.

### Fixed

- The menu beside Update opens with no row lit, so nothing looks chosen before you point at it or press an arrow key.
- `⌫` on the way into a card, pressed while the level was still backing away from it, shows the level whole again. It stayed zoomed in.
- A project in the same folder on another machine opens at its top level with nothing picked. It opened on the part and the card you had left on the first machine.
- Moving to another part of a very large chart while its update is read no longer leaves that part to be worked out in one go, for which Herdr could cut the view off.
- The menu beside Update, the list of models and the save menu close when another project comes in view or a drawing takes the place of the chart, and the keys work there. A menu left open kept them from the panel.
- The keys work again when you come back to the panel with its focus command while the menu beside Update, the list of models or the save menu is open: they go to the menu. No key worked until you closed the menu with the mouse.
- A chart opened from a message closes a menu that was open over it, and the keys work there. The menu stayed open and kept them from the panel.
- Moving to another project says "Looking for a chart…" while its chart is read. On a big chart it could say for a moment that there was none.
- The questions you asked about a project show on its own chart only. They also showed on the chart of the same folder on another machine, and were missing here when you had opened that one first.
- Going back to a chart with a card picked shows what was explained about that card there. It showed what was explained about the same card on the chart you came from.
- A question or an explanation that cannot be started says so in a message when you moved on to another chart meanwhile. It was lost without a word.
- A question that could not be asked, and a reply you began, are still there when you come back to a project. They were lost once you had looked at another one.
- A saved picture with a line separator (U+2028) in a name or a description no longer crashes Safari.
- A level with hundreds of cards opens, zooms and moves without "This view could not be re-rendered" in its place. With more than 150 cards in sight a card shows only its icon and name, and with more than 250 only its box; zoom in to read them.
- Picking a card that hundreds of others use no longer puts "This view could not be re-rendered" in place of the panel. In the details a list of more than 60 cards under "Uses" or "Used by" now scrolls in a box of its own.
- **Draw** and a click on home draw and open the project you clicked. In the side panel, with the terminal in a repository or a chart inside that project, they drew or opened that one instead. The project is now picked then, with its pin, until you choose **Follow the focused space**.
- A chart with files that have no description says how many, above the chart and in the message that it is ready, and **Update** lights up until they have one. When Claude was busy for part of a drawing it still counted as ready, without a word.
- Comments in JavaScript and TypeScript make no difference to the lines. A comment inside an import list hid the import, and an import, route or request that was commented out counted as real.
- A request with a type, such as `axios.get<Order[]>("/orders")`, and a route with one draw their lines. Typed Angular and axios code looked unconnected to its server.
- A request with a joined path, such as `axios.get("/orders/" + id)`, leads to the endpoint for one item. It led to the whole list.
- A request for one item leads to the endpoint with a parameter when a fixed path is beside it: `/orders/${id}` to `/orders/:id`, not to `/orders/stats` or `/orders/new`. It named the wrong one, or drew no line.
- Express, Hono and Fastify routers with a name of their own, such as `ordersRouter`, have their endpoints on the chart.
- A router required where it is mounted, as in `app.use("/api/orders", require("./routes/orders"))`, or mounted after `auth("admin")`, keeps its path. Its endpoints stood there without it, and requests found none.
- Files saved with a byte order mark, as Visual Studio saves C#, are read from their first line, and so is a `tsconfig.json` with one. Lines between C# files went missing.
- `from app import models` in Python draws its line to the module, as `from . import models` does, and the project's own package is no longer listed as an outside one.
- An import in a repository with several Python services stays in its own service, and a file named after a package, such as `clients/redis.py`, no longer hides that package.
- Python scripts in a folder with an `__init__.py` that nothing uses, such as `backend/main.py` with `import models`, draw their lines to the files beside them. These counted as outside packages.
- FastAPI routers imported on one line each keep their own path. They all got the path of the last one.
- FastAPI routes at the router's own path, `@router.get("")`, have their endpoint and lines.
- A Flask or Symfony route with several methods has an endpoint for each, so the request that posts a form finds it.
- `use App\Entity\{Order, User};` in PHP draws a line to each class.
- A pattern with a `*` between braces, such as `{*.config.js,*.config.ts}`, no longer ends the drawing with "Invalid regular expression". Every try asked your Claude for the parts again.
- Deleting or renaming a file while a drawing runs leaves only that file out. The drawing failed, or 40 files went without a description.
- An endpoint whose path changes in another file, such as the one its router is mounted in, gets its name and description at the next update. It lost them for good.
- A part whose files are all deleted leaves the chart, after one update that says what was removed. Its card stayed with 0 files.
- What you type exactly in the search comes first: `GET /orders` before `GET /orders/:id`, and `src/index.ts` before the other files that end in it.
- A picked card that an update takes off its level is no longer picked. Questions were still sent about it, and `i` dimmed every card without a word.
- Zooming out with `−`, folding the details or making the panel another size keeps some of the chart in view. It could leave an empty chart until you pressed `0`.
- A card found with `/`, picked with the arrow keys, or opened from a row in the details or a message comes in view. It could be far below.
- The wheel keeps what is under the pointer in its place at the end of a level too. The chart jumped there.
- The first click on a row in the details works after you dragged the chart.
- The strip above a chart and **Update** see every change in the code: files with a space or an accent in their name, renamed and deleted files, files in a new folder, and an older branch or commit checked out. The chart counted as current. For a folder inside a repository only changes in that folder count.
- A project without git can be drawn when your home folder is a git repository, as with dotfiles in `~/.git`. It said "the home folder is not a project: pick one".
- The parts of a big chart open with their bands, zoom and save button. They could open as "too big for ELK" when each one fits.
- The impact of a part covers the parts inside it, so it agrees with "Used by" and "Uses". It could say that nothing depends on it.
- `a` unfolds the details before it puts the cursor in the question box. With the details folded, the keys stopped working.
- The list of models unfolds the details it stands in, so `m` works with the details folded. No key did anything after it.
- A saved picture or web page only replaces the same view of the same chart. The answers to one question about two cards, and two projects with a chart of the same name, replaced each other's.
- An answer that takes more than half an hour, because the computer slept meanwhile, is shown when it comes. The question said "it stopped before it was done" for good.
- **Stop** ends a question or an explanation whose process is gone, as after a restart. It did nothing, and there was no Reply or Explain for half an hour.
- A question stays when its process is slow to begin, and says why when it never does. It disappeared after two seconds, also when the answer did come.
- A question asked in the side panel, and its answer, show in the full-size tab on the same chart too, and the other way round.
- A machine that is asleep or out of reach only holds up its own projects. The charts of this computer waited for it, and home hid its projects and "Choose a folder…".
- A project whose chart cannot be read opens with the reason and **Draw the chart**, and **Draw** on home draws it. It was stuck on home.
- A project opened from home opens on the level and the card you saw last. It could open on an older level when you had looked at it from two folders.
- `f` uses the Chartroom tab that is open, also one on another chart or in the project's own space, and shows the chart, the level and the card of the side panel there. It could leave the tab on another chart, or open one more each time.
- The Chartroom button goes back to the tab you came from however the full-size tab was opened, and only says so when there is one.
- The impact of a card that hundreds of others depend on no longer puts "This view could not be re-rendered" in place of the panel. A list of more than 60 rows goes a page at a time.
- Your own commits and rebases, and those of your agents, no longer fail with "index.lock: File exists" because the panel looks whether the code moved on at that moment.
- With the terminal on a machine that is asleep or out of reach, `f`, `o` and **Stop** work on the chart in view. `f` opened a tab without a chart, `o` looked for the file on that machine, and **Stop** left the drawing running without a word.
- A `fetch` without a method leads to the endpoint that reads, and one with its method after its headers to the right one. A page that only read the orders was said to create them.
- A request with a quote inside its variable part, such as `` `/orders?ids=${ids.join(",")}` `` or `f"/orders/{order['id']}"`, draws its line.
- A request that starts with a base address in a variable, such as `API_URL + "/orders"`, draws its line, also in Python.
- Express routes written as `router.route("/").get(all).post(create)`, those of `require("express").Router()`, and routes chained to `new Hono()` have their endpoints on the chart.
- A Go route in a group of Gin, Echo or Fiber stands under the path of its group, also in a group inside a group.
- A Symfony route shows its methods wherever they stand in the attribute. It showed as `ANY` with other options before them, or over several lines.
- Routes and requests that are commented out in Python, Go and PHP no longer count as real.
- A router renamed where it is mounted, such as `from .orders import router as orders_router`, taken from a `require` with `{ }`, or passed on by an index file keeps its path.
- A router mounted at two paths has its endpoints at both, and two routers in one file have each their own path. Only the last path counted, for all of them.
- `$lib` in SvelteKit, and `@/`, `~/` or `#/` in an app in a subfolder without a `tsconfig.json`, draw their lines, each to the app the file is in. They counted as outside packages.
- PHP classes of one namespace draw their lines to each other without a `use`, such as a model to the model it has many of and a controller to its base class.
- Go files of one package draw their lines to each other, such as a handler to the store it works with. A package looked like loose files.
- A Go import of another module in the same repository leads to that module's files, by a `replace`, a `go.work` or its name. It counted as an outside package.
- Impact goes on through a queue, a webhook or another connection between two parts, to everything behind it. It stopped there and said a change reaches less than it does.
- With Herdr zoomed in or out, the chart follows the pointer when you drag it, and zooms around the spot under it. At 150% it moved one and a half times as far.
- A card found with `/` on the level you are on keeps the zoom and the place, and moves nothing when it is in view. The level opened anew.
- A double-click on a card with the details folded goes inside that card. The first click unfolded the details, and the second one missed it or opened another.
- Folding the details or another size keeps a big level that is laid out plainly in view, and a project you come back to after that. The chart could be empty until you scrolled or pressed `0`.
- A project that holds a folder or a settings file you may not read can be drawn, such as one with the data of a database in Docker. The drawing ended at it.
- Files Claude did not answer about in a drawing from scratch keep the name and description they had. They lost them.
- The strip that says the code moved on also counts files changed while the chart was drawn, and uncommitted work in the chart that you deleted, renamed, undid or stashed since. A chart drawn before the first commit is compared too.
- A card of a machine that does not answer opens its own project or stays on home with why. It could open the chart of another project, which home then listed on that machine.
- On Linux the parts of a chart of a few hundred files are laid out as elsewhere. They opened laid out plainly, with "Argument list too long".
- When your Claude cannot answer, the panel gives its reason, such as "Not logged in · Please run /login". It showed a piece of JSON.
- A `claude` that the system stops is no longer said to have taken 15 minutes.
- A question or a drawing that could not begin says what went wrong. It showed a line of code, or only "It ended before it began."
- A question asked inside a part, with no card picked, is answered about that part. It was answered about the whole app.
- An explanation that fails says why, beside **Try again**. It went back to **Explain** without a word.
- **Stop** also stops a question or an explanation that has not begun yet. Your Claude answered it anyway.
- A question you stop is listed as stopped. It could say that it failed, with "the drawing was stopped".
- A question asked in the side panel also shows in the full-size tab when it takes a while to begin.
- Find puts a file on top when you type its file name, such as `user.ts`. It could be missing from the list.
- A picture of an impact with **Direct only** says so and no longer replaces the one with all steps, nor does one of another answer to the same words.
- Impact counts and lights every file that uses the picked part, also when a connection your Claude added joins the two parts as well. It left those files out.
- Impact of a file goes on when a connection leads back to its own part, to what depends on the rest of that part.
- `⌫` lands with the part you came from in view, also on a level larger than the view.
- A slow double-click with the details folded goes inside its card, also when the second click lands beside the cards.
- The lines of a level you open with a double-click are as clear as when you open it with the keys.
- An affected card without a description says "affected" on a wide chart too.
- A big project with a folder you may not read says what the first drawing takes before it starts.
- Update lights up for code that comes in with an older date, such as a folder moved in or an older copy put back, and for a file saved while it was read.
- Update lights up when a repository is added to a folder that is charted, or when a project without git gets it.
- An update that is cut off or never begins says so above the chart.
- `install.sh` sets the keys when `keys.json` is empty, and leaves a `keys.json` that is a link a link.
- Endpoints of an Express router show their whole path when it is made by `require("…")()`, mounted in its own file, mounted without a path or followed by another handler.
- Endpoints show the path a router is made with: `prefix` in Koa, `basePath` in Hono, and `register(require("…"), { prefix })` in Fastify.
- A `fetch` with `new URLSearchParams(…)` or `await …` joined to its address leads to the endpoint that reads, not to one that writes.
- Mocked requests of Mock Service Worker draw no lines to the server.
- The endpoints of a Flask blueprint that is made in one file and has its routes in another, as in `auth/__init__.py` and `auth/routes.py`, stand under the path of that blueprint. They stood there without it. The same goes for a FastAPI router.
- A path given to `register_blueprint` in Flask takes the place of the blueprint's own path. The chart showed the two after each other.
- `import logging` or `import redis` in a Python package without an `__init__.py` no longer draws a line to a file of that name beside it.
- Go endpoints written inside chi's `Route`, or on gorilla/mux's `Subrouter`, have their whole path, and `HandleFunc(…).Methods("GET")` shows its method. A request that a Go client makes, such as `client.R().Post("/refunds")`, no longer counts as an endpoint.
- Sample code in a Python docstring or a JavaScript template string gives no endpoints, imports or requests.
- Two apps on one chart that have classes of the same name, such as `App\Models\User` in two Laravel apps, no longer get lines into each other. A class leads to its own app or project first, in PHP, Ruby, C#, Java, Kotlin and Swift.
- A word in a text or a comment draws no line to a class of that name in Swift, Ruby, C#, Java, Kotlin and Elixir: `Text("Settings")` led to `Settings`. Code inside a text still counts.
- A PHP file with Windows line ends keeps its lines after a heredoc with an apostrophe in it.
- A controller in a second `scope` of a Phoenix router gets its line when another scope has one of the same name.
- Rails routes with `only:` or another option on the next line, routes in a `concern`, and `resources` with `module:` show the endpoints the app has, on the right controller.
- Going back to a machine that does not answer leaves the chart you had in view. It brought up the one from the visit before, which could be of another project.
- The level and the card you go to while the terminal is on a machine that does not answer are still there when you are back in the project, by the terminal and from home.
- `f` takes the full-size tab to the level of the side panel at once, also when its machine does not answer. The tab stayed where it was, and jumped there later while you were elsewhere in it.
- `p` brings a project back on the level, the card, the zoom and the place you last saw it on. It opened at 100% from its beginning, and could open an older level.
- A click on a message about a card that is in view keeps the zoom and the place.
- **Update the chart** and `u` work on a chart of this computer while the terminal is on a machine that does not answer, and the panel follows the drawing there. Nothing offers to update the chart of another machine.
- A chart opened from home comes back at the zoom and the place you left, also when you saw it from two folders of the project.
- The spinner on home stays on the card that is being opened when you press an arrow key.
- "Lit on the chart" under an answer or an explanation counts the cards that light up. It counted every name, also of parts that are not on the level or no longer there.
- Why an explanation did not begin is still beside **Try again** when you come back to its card.
- A click on a message opens the level its card is on now, also when a drawing from scratch gave the parts other ids. It opened the whole app with a card picked that is not on it.
- Names in Cyrillic and Greek are written whole in pictures, web pages and on cards when they fit. Each letter counted as wide as a Chinese one.
- A JavaScript file with a few dozen template strings inside each other that are never closed no longer holds up a drawing for good.
- A JavaScript or TypeScript helper that escapes a text, such as `` `'${text.replace(/'/g, "''")}'` ``, no longer hides the endpoints, requests and imports below it.
- A request with its method on the next line, as Prettier writes `axios` and Angular's `this.http` in a long chain, draws its line.
- A request leads to the app's endpoint when a mock server or a test has the same path. It drew no line, so the best tested endpoints had none.
- A router keeps its path when it is mounted with `orders.routes()` in Koa, with a call such as `ordersRouter(db)` in Express, or after `basePath()` in a Hono chain, and a Fastify plugin written in place has the endpoints in it on the chart.
- Python scripts in a folder keep the lines between them when another file imports one of them by its full name, such as `from src.model import Net`. They counted as outside packages.
- `types`, `smtplib` and the other modules of Python itself are no longer listed as outside packages.
- The names after a backslash in a Python import draw their lines, and a FastAPI router or Flask blueprint taken as `orders.router` after `import orders` keeps its path.
- A Rails `resource` with a plural name, such as `resource :settings`, has its endpoints on its controller. They stood on the routes file, and requests led there.
- Rails endpoints in `member { … }` and `collection { … }`, on one line or in braces, are on the chart, `scope :api` gives its path, and a scope whose options go on over the next lines keeps its own.
- `::Order` in Ruby and an attribute by its short name in C#, such as `[Audited]`, draw their line to the class.
- An explanation of a card picked around another part, and a question about it, go by all that the card uses and all that uses it. They only knew of the lines to the part you were inside of.
- A folder with several repositories is drawn when git cannot read one of them, such as a worktree whose own repository is gone. That one is left out, with a line in `draw.log`.
- The calls and the time named before a drawing are close to what it takes. They were less than half of it for a project with many small parts.
- An answer to an older question no longer jumps above the newer one you are reading.
- "Lit on the chart" counts only the cards that light up, also inside a part when an answer names the part around it.
- Impact and "What it relies on" find the same files in whichever order your Claude added a connection to a part and one to a part inside it.
- "Used by", "Inside" and "Uses" stay apart when some cards on a level have no line to the rest. Cards without a line stand in rows within their own band; they could end up in another one, or push two band labels onto each other.
- A long endpoint path in a saved picture or web page ends in "…" inside its card. It ran through the "+2" behind it, or past the edge.
- A description in Chinese or Japanese takes both of its lines on a card, and as many as it needs at the top of a saved picture. It was cut after the first.
- A saved picture of the impact of a file has the file's name on the chart in its title and file name, also one level up, where it was named "db.ts".
- Going back to a project with `p` or "Choose a folder…" opens it where you left it, also when its space is open on a folder inside it. It started at the top level each time.
- `f` goes to the Chartroom tab in the space of a project that is open on a folder inside it. It opened another tab, in the space in front.
- `f` opens the chart in view when you picked another project on the same machine and that machine does not answer. It opened the picked one.
- "Looking for a chart…" stays until a chart is in. "No chart yet" with "Draw the chart" could show instead: when you came back to a big one that was still being read, and for a moment at the end of a first drawing.
- A click on a message goes to the tab of the project on this computer, not to one with the same folder on another machine.
- No message and no sound for a drawing you watched to its end while the terminal was on a machine that does not answer.
- Stop says that the drawing was stopped, or nothing for an update, also while the terminal is on a machine that does not answer. It said in red that the drawing ended before it was done.
- A card you pick with an arrow key while the view is still backing out of a part comes into view.

## [1.5.0] - 2026-12-24

Hear when your Claude is done, and see what an update changed.

### Added

- A message when a chart, an explanation or an answer is ready while you are not looking at that chart: "The chart of Tide tables is ready". A click opens that chart, on the card or level it is about. One that ended early says why, and one you stopped says nothing. With Herdr behind another app the message waits until you are back, and a chart sounds at once, unless Herdr's sounds are off.
- What is new since the last drawing. After an update, a part says "2 new · 4 changed" in green and a file "new", "changed" or "moved", and with no card picked the details list them, with the files that were removed. `w`, or the button with the count beside the zoom, turns it off and on, for every project and until you change it. A saved picture shows it while it is on.

## [1.4.0] - 2026-12-24

Ask on from an answer, and see all of a big level at once.

### Added

- `0`, or a click on the percentage, fits the whole level in view, and then its width again. After zooming or dragging, the first press goes back to the width.
- **Reply** under an answer asks a follow-up question, such as "and why is that?". Your Claude gets the last three questions and answers of the conversation with it, and the reply stands under the answer it follows, in the same card.

### Changed

- Zooming out goes on below 60%, down to 25%, until all of a big level is in view. Lines and their rings get thinner there, so they stay apart.
- The newest eight questions kept per card and per level are now the newest eight conversations, each kept whole.
- A long name on a card takes a second line instead of being cut off, in the panel and in a saved picture. A name too long for two lines shows whole when you hover over the card.

### Fixed

- Zooming with the wheel keeps what is under the pointer in its place, also while a level is narrower than the chart.

## [1.3.0] - 2026-12-24

Save any level as a picture to share, and a chart that is easier to read.

### Added

- `c`, or the button beside the zoom, saves the level in view as a picture in a folder you choose: the whole level with its title and what is lit (the card picked, an impact, an answer), in your theme's colors, as an SVG and, on macOS, a PNG three times as large. Saving the same view again replaces it, and any other file with that name is left alone.

### Fixed

- With **Uses** on, a card says how many of its files are "used" instead of "affected".
- The line above a level's name calls a part what its card calls it, such as "background jobs" instead of "worker".
- The titles in an explanation or an answer, such as "How it works" and "Watch out", stand out as headings. They were bold, which Herdr's font does not have.
- Every ring at the end of a line is round. Some were drawn flat.
- A line no longer disappears behind the label of a band, such as "Uses 5": the label steps aside. Saved pictures too.

## [1.2.0] - 2026-12-23

A home screen with your latest charts, a chart that appears while it is drawn, and a calmer panel around it.

### Added

- The Chartroom opens on a home screen: your latest charts as cards, with what each app does and when it was drawn, the projects without a chart with a **Draw** button, and any folder you choose. `↵` goes back to the chart you had open last, exactly where you left it, and **‹ Chartroom** or `h` goes home from a chart. A chart being drawn shows how far it is.
- Going inside a part zooms in on its card before the level inside appears, and going up backs away from the card you came from, so you see where a level sits in the one above. Levels of more than 60 cards open at once, as before.
- **Open** in a file's details, or `o`, opens the file in your editor (`$VISUAL`, else `$EDITOR`, else `vi`), and a click on one of its endpoints opens it at that line. A project on another machine opens it there.
- A drawing that is stopped, fails or dies keeps the files it described, and the next one asks Claude only for the rest.
- A first drawing shows the chart appear: the app's parts come up as cards that fill as their files are described, with how far it is and about how long it still takes. A drawing that ended early keeps that map on screen, with **Go on from here**. Drawing again from scratch shows the same screen, and an update shows which parts changed and fills those, both with the old chart one press away.
- Before a first drawing of more than 5,000 code files, the Chartroom says how many files, calls to Claude and minutes it takes, and waits for **Draw it**.
- While your Claude answers or explains, the answer's place and the card you asked about breathe, also with another card picked, and an answer that came meanwhile leaves a dot on its card. An explanation can be stopped too.
- The question box grows with your question up to five lines (`⇧↵` starts a new one), says what you ask about, and suggests a few questions to start with.

### Changed

- When your Claude's usage limit is full, a drawing stops at once and says so, with when it resets, instead of failing batch after batch.
- **Explain** is a small button beside **Show impact** instead of a block of its own, which leaves more room for what a card uses and what uses it.
- On a wide screen the path stands in the header beside the project's name, so the row under it is gone and the chart gets its room. The zoom buttons moved to the bottom right corner of the chart, also in the side panel.
- A project without a chart opens on the drawing screen at rest, with **Draw the chart** in the middle of its empty cards, which come to life in place once you click. Without a project there is a **Pick a project** button.
- The line of keys at the bottom is gone. A `?` in the corner of the chart, or the `?` key, shows all of them, with those that do nothing right now dimmed.
- The details scroll to a question once you ask it, and **Ask** is dim while there is nothing to ask.
- A question whose process died, such as when the computer restarted, ends as failed after 31 minutes instead of waiting forever.

## [1.1.0] - 2026-12-20

Rails apps charted through their routes, and the tab bar button gets an icon of its own.

### Added

- A Rails app's endpoints, read from `config/routes.rb` (`resources`, `resource`, verbs, `root`, `namespace` and `scope`), each on the controller action that answers it, so its frontend's requests reach that controller, and `config/routes.rb` links to the controllers it routes to.
- A Rails app's mounted engines (`mount Sidekiq::Web => "/sidekiq"`, `mount Blog::Engine, at: "/blog"`) as endpoints of `config/routes.rb`, which answer the requests under their path that no other endpoint does.
- The routes a Rails app draws from other files (`draw(:admin)` reading `config/routes/admin.rb`), under the `namespace` or `scope` around the `draw`, each on its controller; the drawing file links to the drawn one, and that one to its controllers.
- A file a Rails app draws inside a `resources` or `resource` block is read as part of it: its `member` and `collection` routes, `on:` routes and bare actions (`get :preview`) reach the resource's controller.
- `mods/chartroom/mod.json` and `package.json` carry the version, and a test keeps them equal to the newest release in this changelog.
- The **Chartroom** button in the tab bar shows a pixel sea chart, as the other mods' buttons show their own icons, in place of Herdr's grey layers glyph.

### Changed

- The code is split into small modules by what they do: the readers and resolvers in `draw/` by language, and the panel's class, chart and model by concern. Nothing changes in how the Chartroom works.

## [1.0.0] - 2026-12-19

The first release: an add-on for the [Herdr app](https://herdr.dev) that draws an interactive map of a codebase, with the developer's own Claude naming its parts and describing every file.

### The chart

- **Explore.** Each level in three bands: what uses a part, what is inside it, what it uses, laid out with ELK and lines at right angles. Double-click a card to go inside, scroll to zoom around the pointer, drag to move.
- **Find.** A search box in the panel header goes straight to a part, file or endpoint by its name, its path or a route such as `GET /orders`, with what it finds in a dropdown.
- **Impact.** Pick a card and press `i`: everything that depends on it lights up, any number of steps away, without Claude. The details group it by step, say why each card is affected and what carries it, and show the chain back. **Uses** turns the question around, and **Direct only** keeps one step.
- **Explain and Ask.** Your Claude explains any card, or answers a question about a card or a level, with the cards it names lit. Pick the model it is asked on, Opus and Sonnet by version.
- **Stay current.** A strip shows when the code moved on. An update re-describes only the files that changed and keeps the other explanations. **Draw again** names the parts anew, after saying the files, calls and time it takes.
- **Fits in.** Full size in a tab of its own or as a side panel (`⌥⌘F`, `⌥⇧⌘F`), following the focused space or any project picked from a dropdown, in the Herdr theme's colors. The details panel resizes by its edge and folds away.

### Drawing

- **Every code file is charted**, however large the project, in one read-only `claude -p` call for the parts and batches on a faster model for the descriptions. A big file is described by all it holds.
- **Lines between files** come from what the code imports, in JavaScript, TypeScript, Python, Go, PHP, Java, Kotlin, Rust, Dart, Ruby, Elixir, C# and Swift:
  - paths, TypeScript `paths` and a project's own `.d.ts` files, Python packages, Go modules, PSR-4, Rust crates and workspaces, Dart `pubspec.yaml` packages;
  - **names in scope** where a file sees types without importing a file: C# namespaces, usings and `.csproj` global usings; Rails' classes loaded by name, and its associations (`has_many :orders`); Elixir aliases and Phoenix router scopes; Swift modules; Java and Kotlin types of a file's own package, with wildcard imports narrowed to the types a file uses.
- **Web requests** are matched to the endpoints that answer them (Express, Hono, Fastify, Next.js, FastAPI, Flask, Symfony, Go), and the routers' mount paths are followed.
- **Outside services** are named from the packages, addresses and programs the code uses, git and Claude Code among them, each with its lines.

### Install

- `./install.sh` links the mod, binds its keys and adds a **Chartroom** button to the layout's tab bar, on a fresh Herdr setup and in any layout, finding the tab bar by the mod that draws it. Where it cannot, it changes nothing and says what to add by hand.

[Unreleased]: https://github.com/PieterLuypaert/chartroom/compare/v1.5.0...HEAD
[1.5.0]: https://github.com/PieterLuypaert/chartroom/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/PieterLuypaert/chartroom/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/PieterLuypaert/chartroom/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/PieterLuypaert/chartroom/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/PieterLuypaert/chartroom/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/PieterLuypaert/chartroom/releases/tag/v1.0.0
