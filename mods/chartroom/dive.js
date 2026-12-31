import { cameraAt, eased, inSight, middleOf, nearZoom } from "./dive-model.js";

const DIVE_MS = 380;
const FRAME_MS = 8;
const MAX_CARDS = 60;

export class Dive {
  diveInto(id, cx, open) {
    const box = this.boxToDive(id);
    if (!box) return open(cx);
    const { zoom, pan } = this;
    const card = middleOf(box);
    const middle = { x: card.x - pan.x, y: card.y + this.headingAtOne() * this.zoomNow() - pan.y };
    this.runDive({ id, isInto: true, ...this.zoomsFor(box), middleNow: () => middle, rest: this.dive?.rest ?? { zoom, pan }, open }, cx);
  }

  diveOutOf(id, cx) {
    const box = this.boxToDive(id);
    if (!box) return;
    const zooms = this.zoomsFor(box);
    const card = middleOf(box);
    const pan = this.panShowing(box);
    const middleNow = () => ({ x: card.x - pan.x, y: card.y + this.headingAtOne() * zooms.far - pan.y });
    this.runDive({ id, isInto: false, ...zooms, middleNow, rest: { zoom: null, pan } }, cx);
  }

  boxToDive(id) {
    const { laid, note } = this.view(null);
    return laid && !note && laid.cards.length <= MAX_CARDS ? laid.cards.find((card) => card.id === id) ?? null : null;
  }

  zoomsFor(box) {
    const far = this.zoomNow();
    return { far, near: nearZoom({ card: box, view: this.visible(), zoom: far }) };
  }

  runDive(dive, cx) {
    const { chart, levelAsked } = this;
    this.dive = Object.assign(dive, { startedAt: Date.now(), isLost: false, top: this.headingAtOne() * this.zoomNow() });
    const step = (cx) => {
      if (this.dive !== dive || this.levelAsked !== levelAsked) return;
      if (this.chart !== chart) return this.endDive();
      if (dive.isLost || Date.now() - dive.startedAt >= DIVE_MS) return this.land(dive, cx);
      cx.notify();
      cx.timer.after(FRAME_MS, step);
    };
    step(cx);
  }

  followDive() {
    const { dive } = this;
    if (dive && !dive.isLost) dive.isLost = !this.look(dive, eased(Math.min(1, (Date.now() - dive.startedAt) / DIVE_MS)));
  }

  laidInSight(laid) {
    if (!this.dive && laid.cards.length <= MAX_CARDS) return laid;
    const top = this.dive?.top ?? (this.isWide() ? this.headingNow() : 0);
    return { ...laid, cards: inSight(laid.cards, { origin: { x: -this.pan.x, y: top - this.pan.y }, view: this.visible(), hovered: this.hovered }) };
  }

  look(dive, share) {
    const { id, isInto, far, near, middleNow } = dive;
    const { zoom, at } = cameraAt({ far, near, middle: middleNow(), view: this.visible(), share: isInto ? share : 1 - share });
    const top = this.headingAtOne() * zoom;
    this.zoom = zoom;
    const box = this.view(null).laid?.cards.find((card) => card.id === id);
    if (!box) return false;
    const card = middleOf(box);
    this.pan = { x: card.x - at.x, y: card.y + top - at.y };
    dive.top = top;
    return true;
  }

  land(dive, cx) {
    if (dive.isInto) return dive.open(cx);
    this.endDive();
    this.reveal(dive.id);
    if (this.selected !== dive.id) this.reveal(this.selected);
    cx.notify();
  }

  endDive() {
    if (!this.dive) return;
    Object.assign(this, this.dive.rest);
    this.dive = null;
  }
}
