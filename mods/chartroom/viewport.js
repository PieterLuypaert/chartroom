import { settings } from "herdr";
import { leastZoom, panToShow, wholeFit } from "./fit.js";
import { FADE } from "./lines.js";

const ENTER_MS = 30;
const MOVE_MS = 260;
const MAX_ZOOM = 1.6;
const DRAG_STEP = 4;
const KEEP_IN_VIEW = 120;
const WHEEL_REST_MS = 160;
const HEADING_HEIGHT = 130;
const SAME_ZOOM = 0.005;

const appZoom = () => Number(settings()?.zoom) || 1;

export class Viewport {
  enter(cx) {
    const count = ++this.levelCount;
    this.zoom = null;
    this.pan = { x: 0, y: 0 };
    this.isEntering = true;
    this.dive = null;
    this.shownCard = null;
    this.levelFade = FADE;
    cx.timer.after(ENTER_MS, (cx) => {
      if (this.levelCount !== count) return;
      this.isEntering = false;
      cx.notify();
    });
  }

  light(cx) {
    const count = ++this.litCount;
    this.isLitEntering = true;
    cx.timer.after(ENTER_MS, (cx) => {
      if (this.litCount !== count) return;
      this.isLitEntering = false;
      cx.notify();
    });
  }

  // The app reports sizes, places and distances in the window's points, and draws in its own zoomed ones.
  unzoomed(size) {
    const zoom = appZoom();
    return { width: size.width / zoom, height: size.height / zoom };
  }

  unzoomedPoint(point) {
    const zoom = appZoom();
    return { x: point.x / zoom, y: point.y / zoom };
  }

  resized(reported, cx) {
    const size = this.unzoomed(reported);
    const isChange = this.hasSize && Math.round(size.width) !== Math.round(this.size.width);
    this.keepInView(() => {
      this.size = size;
    });
    this.hasSize = true;
    this.fitQuestion();
    if (isChange && this.chart) this.moving(cx);
    cx.notify();
  }

  moving(cx) {
    const count = ++this.moveCount;
    this.isMoving = true;
    cx.timer.after(MOVE_MS, (cx) => {
      if (this.moveCount !== count) return;
      this.isMoving = false;
      cx.notify();
    });
  }

  isLevelShown() {
    return Boolean(this.memo?.laid) && this.memo.chart === this.chart && this.memo.focus === this.focus;
  }

  // The pan is in pixels of the zoom it was made at.
  zoomedFrom(before) {
    if (!this.isLevelShown()) return 1;
    this.view(null);
    const scale = this.zoomNow() / before;
    if (this.headingHeight && !this.dive) this.headingHeight *= scale;
    return scale;
  }

  keepInView(change) {
    const layoutNow = () => this.levelKey(this.focus, this.direction());
    const before = this.isLevelShown() && !this.dive ? { layout: layoutNow(), zoom: this.zoomNow() } : null;
    change();
    if (!before) return;
    const layout = layoutNow();
    if (layout === before.layout) {
      const scale = this.zoomedFrom(before.zoom);
      this.panTo(this.pan.x * scale, this.pan.y * scale);
    } else if (this.layouts.has(layout)) {
      Object.assign(this, { zoom: null, pan: { x: 0, y: 0 } });
      this.zoomedFrom(before.zoom);
      this.reveal(this.selected);
    }
  }

  reveal(id) {
    const card = this.dive ? null : this.view(null).laid?.cards.find((one) => one.id === id);
    if (!card) return;
    this.shownCard = id;
    const { x, y } = this.panShowing(card);
    if (x !== this.pan.x || y !== this.pan.y) this.panTo(x, y);
  }

  panShowing(card) {
    const { width, height } = this.visible();
    const top = this.isWide() ? this.headingNow() : 0;
    return { x: panToShow(this.pan.x, card.x, card.w, Math.min(width, this.chartWidth())), y: panToShow(this.pan.y, top + card.y, card.h, height) };
  }

  // The heading and the chart are measured after the draw that shows a card.
  revealAgain() {
    if (this.shownCard && this.shownCard === this.selected) this.reveal(this.shownCard);
  }

  viewSized(size, cx) {
    this.viewSize = this.unzoomed(size);
    if (this.isLevelShown() && !this.dive) this.panTo(this.pan.x, this.pan.y);
    this.revealAgain();
    cx.notify();
  }

  zoomTo(next, cx) {
    const before = this.zoomNow();
    this.shownCard = null;
    this.zoom = next === null ? null : this.zoomWithin(next);
    const scale = this.zoomedFrom(before);
    if (next === null) this.pan = { x: 0, y: 0 };
    else this.panTo(this.pan.x * scale, this.pan.y * scale);
    this.moving(cx);
    cx.notify();
  }

  zoomWithin(next) {
    const least = leastZoom(this.levelAtOne(), this.visible());
    return Math.min(MAX_ZOOM, Math.max(Math.min(least, this.zoomNow()), next));
  }

  levelAtOne() {
    const laid = this.memo?.laid;
    return laid?.lines ? { width: (laid.width - (laid.left ?? 0)) / laid.zoom, height: laid.height / laid.zoom + this.headingAtOne() } : null;
  }

  wholeNext() {
    const size = this.levelAtOne();
    if (!size || this.zoom !== null || this.pan.x || this.pan.y) return null;
    const whole = wholeFit(size, this.visible());
    return whole.zoom < this.zoomNow() - SAME_ZOOM ? whole : null;
  }

  fitLevel(cx) {
    const whole = this.wholeNext();
    if (!whole) return this.zoomTo(null, cx);
    const before = this.zoomNow();
    Object.assign(this, whole, { shownCard: null });
    this.zoomedFrom(before);
    this.moving(cx);
    cx.notify();
  }

  wheelZoom(next, around, cx) {
    const before = this.zoomNow();
    const left = this.memo?.laid?.left ?? 0;
    this.shownCard = null;
    this.zoom = this.zoomWithin(next);
    const scale = this.zoomedFrom(before);
    const at = around ?? { x: left, y: 0 };
    this.panTo((this.pan.x + at.x - left) * scale + (this.memo?.laid?.left ?? 0) - at.x, (this.pan.y + at.y) * scale - at.y);
    const count = ++this.wheelCount;
    this.isWheeling = true;
    cx.timer.after(WHEEL_REST_MS, (cx) => {
      if (count !== this.wheelCount) return;
      this.isWheeling = false;
      cx.notify();
    });
    cx.notify();
  }

  panTo(x, y) {
    const laid = this.memo?.laid;
    const view = this.visible();
    const width = Math.max(laid?.width ?? 0, KEEP_IN_VIEW);
    const height = Math.max((laid?.height ?? 0) + (this.isWide() ? this.headingNow() : 0), KEEP_IN_VIEW);
    const between = (value, low, high) => Math.min(high, Math.max(low, value));
    this.pan = { x: between(x, KEEP_IN_VIEW - view.width, width - KEEP_IN_VIEW), y: between(y, KEEP_IN_VIEW - view.height, height - KEEP_IN_VIEW) };
  }

  pressed(e) {
    this.drag = { ...this.unzoomedPoint(e.position), pan: { ...this.pan } };
    this.didDrag = false;
    this.isCardClick = false;
    this.shownCard = null;
  }

  dragged(e, cx) {
    if (!this.drag) return;
    const at = this.unzoomedPoint(e.position);
    const dx = at.x - this.drag.x;
    const dy = at.y - this.drag.y;
    if (!this.didDrag && Math.hypot(dx, dy) < DRAG_STEP) return;
    this.didDrag = true;
    this.panTo(this.drag.pan.x - dx, this.drag.pan.y - dy);
    cx.notify();
  }

  released(cx) {
    if (!this.drag) return;
    this.drag = null;
    cx.notify();
  }

  visible() {
    return this.viewSize ?? { width: this.chartWidth(), height: this.size.height };
  }

  headingSized(size, cx) {
    const height = this.unzoomed(size).height;
    if (!this.dive && Math.round(height) === Math.round(this.headingHeight ?? -1)) return;
    this.headingHeight = height;
    this.revealAgain();
    if (!this.dive) cx.notify();
  }

  zoomNow() {
    return this.memo?.laid?.zoom ?? 1;
  }

  headingNow() {
    return this.headingHeight ?? HEADING_HEIGHT * this.zoomNow();
  }

  headingAtOne() {
    return this.isWide() ? this.headingNow() / this.zoomNow() : 0;
  }

  hover(id, isHovered, cx) {
    const next = isHovered ? id : this.hovered === id ? null : this.hovered;
    if (next === this.hovered) return;
    this.hovered = next;
    if (!this.dive) cx.notify();
  }

  wheel(e, cx) {
    if (!this.memo?.laid || this.isSearching || this.isPicking || this.isKeysOpen || this.isSaveMenuOpen) return;
    const m = e.modifiers ?? {};
    const delta = { x: e.delta?.x ?? 0, y: e.delta?.y ?? 0 };
    if (!(m.shift || m.platform) && this.memo.laid.lines) {
      if (Math.abs(delta.y) >= 0.5) this.wheelZoom(this.zoomNow() * Math.pow(1.0025, delta.y), e.local_position ? this.unzoomedPoint(e.local_position) : null, cx);
    } else {
      const { x, y } = this.unzoomedPoint(delta);
      this.shownCard = null;
      this.panTo(this.pan.x - x, this.pan.y - y);
      cx.notify();
    }
    cx.stop_propagation();
  }
}
