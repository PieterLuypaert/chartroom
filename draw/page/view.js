const LEAST_ZOOM = 0.15;
const MOST_ZOOM = 2;
const SNUG = 0.75;
const OUT = 0.6;
const STEP = 1.2;
const KEEP_IN_VIEW = 120;
const MARGIN = 24;
const DRAG_STEP = 5;
const TWICE_MS = 400;
const SAME = 0.005;
const LINE_PX = 16;
const MOST_PINCH = 25;

const between = (value, low, high) => Math.min(high, Math.max(low, value));

const placed = (size, view, zoom) => ({ zoom, x: Math.max(0, (view.width - size.width * zoom) / 2), y: 0 });

export const widthFit = (size, view) => placed(size, view, between(view.width / size.width, SNUG, 1));

export function wholeFit(size, view) {
  const zoom = between(Math.min(view.width / size.width, view.height / size.height), LEAST_ZOOM, 1);
  return { ...placed(size, view, zoom), y: Math.max(0, (view.height - size.height * zoom) / 2) };
}

export function keptInView(camera, size, view) {
  const along = (at, whole, room) => between(at, KEEP_IN_VIEW - whole * camera.zoom, room - KEEP_IN_VIEW);
  return { zoom: camera.zoom, x: along(camera.x, size.width, view.width), y: along(camera.y, size.height, view.height) };
}

export function zoomedAt(camera, wanted, at, least) {
  const zoom = between(wanted, Math.min(least, camera.zoom), MOST_ZOOM);
  const by = zoom / camera.zoom;
  return { zoom, x: at.x - (at.x - camera.x) * by, y: at.y - (at.y - camera.y) * by };
}

export function broughtIn(camera, box, view) {
  const along = (at, start, length, room) => {
    const from = at + start * camera.zoom;
    const to = from + length * camera.zoom;
    if (from < MARGIN || length * camera.zoom > room - 2 * MARGIN) return at + MARGIN - from;
    return to > room - MARGIN ? at + room - MARGIN - to : at;
  };
  return { zoom: camera.zoom, x: along(camera.x, box.x, box.width, view.width), y: along(camera.y, box.y, box.height, view.height) };
}

export const linksOf = (level, card) => ({
  uses: level.lines.filter(([from]) => from === card).map(([, to, words]) => ({ card: to, words })),
  usedBy: level.lines.filter(([, to]) => to === card).map(([from, , words]) => ({ card: from, words })),
});

export function levelAt(levels, hash) {
  if (!hash.startsWith("#/")) return 0;
  try {
    const part = decodeURIComponent(hash.slice(2));
    return Math.max(0, levels.findIndex((level) => level.part === part));
  } catch {
    return 0;
  }
}

export const hashOf = (level) => `#/${encodeURIComponent(level.part ?? "")}`;

export function cameFrom(levels, before, now) {
  const { trail } = levels[before];
  const at = trail.indexOf(now);
  return at < 0 || at === trail.length - 1 ? null : trail[at + 1];
}

function made(tag, { text = "", on = null, ...more } = {}, ...inside) {
  const one = document.createElement(tag);
  for (const [name, value] of Object.entries(more)) one.setAttribute(name, value);
  if (tag === "button") one.type = "button";
  if (on) one.addEventListener("click", on);
  one.append(...(text ? [text] : []), ...inside);
  return one;
}

function icon(name) {
  const space = "http://www.w3.org/2000/svg";
  const one = document.createElementNS(space, "svg");
  const use = document.createElementNS(space, "use");
  use.setAttribute("href", `#${name}`);
  one.setAttribute("class", "icon");
  one.setAttribute("aria-hidden", "true");
  one.append(use);
  return one;
}

class ChartPage {
  constructor() {
    this.data = JSON.parse(document.getElementById("chart").textContent);
    for (const id of ["stage", "world", "told", "said", "trail", "up", "details"]) this[id] = document.getElementById(id);
    this.drawn = [this.world.firstElementChild, ...[...document.querySelectorAll("template[data-level]")].map((one) => one.content.firstElementChild)];
    Object.assign(this, { at: 0, picked: null, camera: { x: 0, y: 0, zoom: 1 }, isMoved: false, isWhole: false, pressed: null, pointers: new Map(), hold: null, didDrag: false });
    document.body.classList.add("live");
    this.listen();
    this.show(levelAt(this.data.levels, location.hash), null);
  }

  listen() {
    this.stage.addEventListener("click", (event) => this.clicked(event));
    this.stage.addEventListener("focusin", (event) => this.focused(event));
    this.stage.addEventListener("wheel", (event) => this.wheeled(event), { passive: false });
    this.stage.addEventListener("pointerdown", (event) => this.pointerDown(event));
    this.stage.addEventListener("pointermove", (event) => this.pointerMoved(event));
    for (const name of ["pointerup", "pointercancel"]) this.stage.addEventListener(name, (event) => this.pointerUp(event));
    this.listenToSafari();
    this.up.addEventListener("click", () => this.goUp());
    document.getElementById("zoom-out").addEventListener("click", () => this.zoomBy(1 / STEP));
    document.getElementById("zoom-in").addEventListener("click", () => this.zoomBy(STEP));
    document.getElementById("zoom-fit").addEventListener("click", () => this.fitNext());
    document.addEventListener("keydown", (event) => this.keyDown(event));
    addEventListener("hashchange", () => {
      const next = levelAt(this.data.levels, location.hash);
      if (next !== this.at) this.show(next);
    });
    new ResizeObserver(() => this.resized()).observe(this.stage);
  }

  // Safari on a Mac tells of a pinch on the trackpad with events of its own.
  listenToSafari() {
    let from = 1;
    this.stage.addEventListener("gesturestart", (event) => {
      event.preventDefault();
      from = this.camera.zoom;
    });
    this.stage.addEventListener("gesturechange", (event) => {
      event.preventDefault();
      if (this.pointers.size === 0) this.zoomTo(from * event.scale, this.placeOf(event));
    });
  }

  view() {
    return { width: this.stage.clientWidth, height: this.stage.clientHeight };
  }

  placeOf(event) {
    const box = this.stage.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  go(level) {
    this.show(level);
    location.hash = hashOf(this.data.levels[level]);
  }

  goUp() {
    const above = this.data.levels[this.at].trail.at(-2);
    if (above !== undefined) this.go(above);
  }

  show(level, from = this.at) {
    const below = from === null ? null : cameFrom(this.data.levels, from, level);
    const { name } = this.data.levels[level];
    this.at = level;
    this.picked = null;
    this.world.replaceChildren(document.importNode(this.drawn[level], true));
    this.stage.setAttribute("aria-label", `${name}, chart`);
    document.title = level === 0 ? this.data.name : `${name} · ${this.data.name}`;
    const { offsetWidth, offsetHeight } = this.world;
    this.size = { width: offsetWidth, height: offsetHeight };
    this.fit(false);
    this.showTrail();
    this.pick(below === null ? null : this.data.cards.findIndex((card) => card.opens === below));
    if (from !== null) (this.cardNow() ?? this.stage).focus({ preventScroll: true });
  }

  showTrail() {
    const { trail } = this.data.levels[this.at];
    this.up.hidden = trail.length < 2;
    this.trail.replaceChildren(...trail.map((level, index) => {
      const isHere = index === trail.length - 1;
      return made("button", { text: this.data.levels[level].name, on: () => !isHere && this.go(level), ...(isHere && { "aria-current": "page" }) });
    }));
    this.trail.scrollLeft = this.trail.scrollWidth;
  }

  cards() {
    return [...this.world.querySelectorAll("[data-card]")];
  }

  cardNow() {
    return this.picked === null ? null : this.world.querySelector(`[data-card="${this.picked}"]`);
  }

  pick(card, isBroughtIn = true) {
    this.cardNow()?.classList.remove("picked");
    this.picked = card;
    const now = this.cardNow();
    if (!now) this.picked = null;
    now?.classList.add("picked");
    for (const one of this.cards()) one.setAttribute("tabindex", "-1");
    (now ?? this.world.querySelector("[data-card]"))?.setAttribute("tabindex", "0");
    this.light();
    this.tell();
    if (now && isBroughtIn) this.bringIn(now);
  }

  light() {
    const { lines } = this.data.levels[this.at];
    this.world.firstElementChild.classList.toggle("focused", this.picked !== null);
    for (const one of this.world.querySelectorAll("[data-line]")) {
      const [from, to] = lines[one.dataset.line];
      const isLit = this.picked !== null && (from === this.picked || to === this.picked);
      one.classList.toggle("lit", isLit);
      if (isLit) one.parentNode.append(one);
    }
  }

  tell() {
    this.told.replaceChildren(...(this.picked === null ? this.levelTold() : this.cardTold(this.data.cards[this.picked])));
    const { about, counts } = this.picked === null ? this.data.levels[this.at] : this.data.cards[this.picked];
    this.said.textContent = about || counts || "";
    this.details.scrollTop = 0;
  }

  levelTold() {
    const { name, about, counts } = this.data.levels[this.at];
    return [
      made("h1", { text: name }, ...(counts ? [made("small", { text: counts })] : [])),
      made("p", { text: about }),
      made("p", { class: "hint", text: "Pick a card to see what it uses and what uses it. Press one with › twice to go inside." }),
    ];
  }

  cardTold({ name, word, about, opens, where, routes = [] }) {
    const { uses, usedBy } = linksOf(this.data.levels[this.at], this.picked);
    return [
      made("h1", { text: name }, made("small", { text: word })),
      ...(opens === undefined ? [] : [made("button", { class: "inside", text: "Go inside ›", on: () => this.go(opens) })]),
      made("p", { text: about || "No description yet." }),
      ...(where ? [made("p", { class: "where", text: where })] : []),
      ...routes.map(([method, path]) => made("p", { class: "route" }, made("b", { text: method }), made("code", { text: path }))),
      ...this.linksTold("Uses", uses),
      ...this.linksTold("Used by", usedBy),
    ];
  }

  linksTold(title, links) {
    if (!links.length) return [];
    return [made("h2", { text: `${title} ${links.length}` }), ...links.map(({ card, words }) => {
      const { name, icon: look } = this.data.cards[card];
      return made("button", { class: "link", on: () => this.pickAndFocus(card) }, icon(look), made("b", { text: name }), made("span", { text: words }));
    })];
  }

  pickAndFocus(card) {
    this.pick(card);
    this.cardNow()?.focus({ preventScroll: true });
  }

  clicked(event) {
    if (this.didDrag) return;
    const one = event.target.closest("[data-card]");
    if (!one) return this.pick(null);
    const card = Number(one.dataset.card);
    const isTwice = this.pressed?.card === card && event.timeStamp - this.pressed.at < TWICE_MS;
    this.pressed = { card, at: event.timeStamp };
    const { opens } = this.data.cards[card];
    // A screen reader's press has no click count, and comes after the focus that picked the card.
    if (!isTwice) this.pick(card === this.picked && event.detail > 0 ? null : card, false);
    else if (opens !== undefined) this.go(opens);
  }

  focused(event) {
    const one = event.target.closest("[data-card]");
    if (!one || !one.matches(":focus-visible")) return;
    if (Number(one.dataset.card) === this.picked) this.bringIn(one);
    else this.pick(Number(one.dataset.card));
  }

  step(by) {
    const all = this.cards();
    if (!all.length) return;
    const at = all.findIndex((one) => Number(one.dataset.card) === this.picked);
    const next = at < 0 ? (by > 0 ? 0 : all.length - 1) : between(at + by, 0, all.length - 1);
    this.pickAndFocus(Number(all[next].dataset.card));
  }

  keyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const isOnChart = !event.target.closest?.("#details, #zoom, header");
    const opens = this.data.cards[this.picked]?.opens;
    const own = event.target.closest?.("[data-card]");
    const isPress = isOnChart && (event.key === "Enter" || event.key === " ");
    const steps = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    if (isOnChart && steps[event.key]) this.step(steps[event.key]);
    else if (isPress && own && Number(own.dataset.card) !== this.picked) this.pick(Number(own.dataset.card));
    else if (isPress && event.key === "Enter" && opens !== undefined) this.go(opens);
    else if (isPress) return event.preventDefault();
    else if (event.key === "Backspace") this.goUp();
    else if (event.key === "Escape" && this.picked !== null) this.pick(null);
    else if (event.key === "Escape") this.goUp();
    else if (event.key === "+" || event.key === "=") this.zoomBy(STEP);
    else if (event.key === "-") this.zoomBy(1 / STEP);
    else if (event.key === "0") this.fitNext();
    else return;
    event.preventDefault();
  }

  moveTo(camera, isGliding = false) {
    this.camera = keptInView(camera, this.size, this.view());
    const { x, y, zoom } = this.camera;
    this.world.classList.toggle("gliding", isGliding);
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    document.getElementById("zoom-fit").textContent = `${Math.round(zoom * 100)}%`;
  }

  fit(isWhole, isGliding = false) {
    Object.assign(this, { isMoved: false, isWhole });
    this.moveTo((isWhole ? wholeFit : widthFit)(this.size, this.view()), isGliding);
  }

  fitNext() {
    const isSame = Math.abs(wholeFit(this.size, this.view()).zoom - this.camera.zoom) < SAME;
    this.fit(!this.isMoved && !this.isWhole && !isSame, true);
  }

  resized() {
    if (this.isMoved) this.moveTo(this.camera);
    else this.fit(this.isWhole);
  }

  zoomTo(zoom, at, isGliding = false) {
    this.isMoved = true;
    this.moveTo(zoomedAt(this.camera, zoom, at, Math.min(OUT, wholeFit(this.size, this.view()).zoom)), isGliding);
  }

  zoomBy(by) {
    const { width, height } = this.view();
    this.zoomTo(this.camera.zoom * by, { x: width / 2, y: height / 2 }, true);
  }

  bringIn(one) {
    const world = this.world.getBoundingClientRect();
    const card = one.getBoundingClientRect();
    const scale = world.width / this.size.width || 1;
    const box = { x: (card.left - world.left) / scale, y: (card.top - world.top) / scale, width: card.width / scale, height: card.height / scale };
    const next = broughtIn(this.camera, box, this.view());
    if (next.x === this.camera.x && next.y === this.camera.y) return;
    this.isMoved = true;
    this.moveTo(next, true);
  }

  wheeled(event) {
    event.preventDefault();
    const by = event.deltaMode === 1 ? LINE_PX : 1;
    const [across, down] = [event.deltaX * by, event.deltaY * by];
    if (!event.ctrlKey && (event.shiftKey || event.metaKey)) {
      this.isMoved = true;
      return this.moveTo({ ...this.camera, x: this.camera.x - across, y: this.camera.y - down });
    }
    this.zoomTo(this.camera.zoom * (event.ctrlKey ? 1.01 ** -between(down, -MOST_PINCH, MOST_PINCH) : 1.0025 ** -down), this.placeOf(event));
  }

  pointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (this.pointers.size === 0) this.didDrag = false;
    this.pointers.set(event.pointerId, this.placeOf(event));
    this.holdOn();
  }

  holdOn() {
    const [one, two] = this.pointers.values();
    if (!one) this.hold = null;
    else this.hold = { camera: this.camera, at: two ? { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 } : one, apart: two ? Math.hypot(one.x - two.x, one.y - two.y) : null };
  }

  pointerMoved(event) {
    if (!this.pointers.has(event.pointerId)) return;
    if (event.pointerType === "mouse" && !(event.buttons & 1)) return this.pointerUp(event);
    this.pointers.set(event.pointerId, this.placeOf(event));
    const { camera, at, apart } = this.hold;
    this.holdOn();
    const now = this.hold;
    this.hold = { camera, at, apart };
    const by = { x: now.at.x - at.x, y: now.at.y - at.y };
    if (!this.didDrag && apart === null && Math.hypot(by.x, by.y) < DRAG_STEP) return;
    if (!this.didDrag) for (const id of this.pointers.keys()) this.stage.setPointerCapture(id);
    Object.assign(this, { didDrag: true, isMoved: true });
    const zoomed = apart ? zoomedAt(camera, (camera.zoom * now.apart) / apart, at, LEAST_ZOOM) : camera;
    this.moveTo({ zoom: zoomed.zoom, x: zoomed.x + by.x, y: zoomed.y + by.y });
  }

  pointerUp(event) {
    if (this.pointers.delete(event.pointerId)) this.holdOn();
  }
}

if (typeof document !== "undefined") new ChartPage();
