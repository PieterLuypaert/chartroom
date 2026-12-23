import { frameOf, prebuildLines } from "./lines.js";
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
    this.runDive({ id, isInto: true, ...this.zoomsFor(box), middleNow: () => middle, rest: { zoom, pan }, open }, cx);
  }

  diveOutOf(id, cx) {
    const box = this.boxToDive(id);
    if (!box) return;
    const zooms = this.zoomsFor(box);
    const card = middleOf(box);
    const middleNow = () => ({ x: card.x, y: card.y + this.headingAtOne() * zooms.far });
    this.runDive({ id, isInto: false, ...zooms, middleNow, rest: { zoom: null, pan: { x: 0, y: 0 } } }, cx);
  }

  boxToDive(id) {
    const { laid, note } = this.view(null);
    return laid && !note && laid.cards.length <= MAX_CARDS ? laid.cards.find((card) => card.id === id) ?? null : null;
  }

  zoomsFor(box) {
    const far = this.zoomNow();
    return { far, near: nearZoom({ card: box, view: this.visible(), zoom: far }) };
  }

  headingAtOne() {
    return this.isWide() ? this.headingNow() / this.zoomNow() : 0;
  }

  runDive(dive, cx) {
    const { chart, levelAsked } = this;
    const { laid } = this.view(null);
    const drawn = { ...laid, frame: frameOf(laid) };
    prebuildLines(drawn);
    this.dive = Object.assign(dive, { startedAt: Date.now(), isLost: false, top: this.headingAtOne() * this.zoomNow(), drawn });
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

  laidOnTheWay(laid) {
    if (!this.dive) return laid;
    const { drawn, top } = this.dive;
    return { ...laid, drawn, cards: inSight(laid.cards, { origin: { x: -this.pan.x, y: top - this.pan.y }, view: this.visible() }) };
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
    cx.notify();
  }

  endDive() {
    if (!this.dive) return;
    Object.assign(this, this.dive.rest);
    this.dive = null;
  }
}
