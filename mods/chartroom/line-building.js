import { frameOf, LINE_WIDTH, LIT_LINE_WIDTH, NO_LINES, ringBoxes, strokeSteps, thinned } from "./lines.js";
import { RingsView, StrokesView } from "./line-views.js";
import { pauseOn } from "./shared.js";

// Herdr limits how long one view may draw, and handing over a path takes time for each of its points.
const MOST_LINES = 200;
const MOST_POINTS = 1200;
const POINTS_OF_A_CURVE = 4;

const WIDTHS = { all: LINE_WIDTH, lit: LIT_LINE_WIDTH, hot: LINE_WIDTH };

const zoomOf = (laid) => laid.zoom ?? 1;

const areSame = (some, others) => some === others || (some.length === others.length && some.every((line, index) => line.key === others[index].key));

function* viewfuls(lines) {
  let some = [];
  let count = 0;
  for (const line of lines) {
    const more = line.points?.length ?? POINTS_OF_A_CURVE;
    if (some.length === MOST_LINES || (some.length && count + more > MOST_POINTS)) {
      yield some;
      some = [];
      count = 0;
    }
    some.push(line);
    count += more;
  }
  if (some.length) yield some;
}

function* lineSteps({ laid, lines }, layer, sliceMs) {
  const [zoom, frame] = [zoomOf(laid), frameOf(laid)];
  const built = [];
  for (const some of viewfuls(lines)) {
    const strokes = yield* strokeSteps(some, WIDTHS[layer], frame, thinned(zoom), sliceMs);
    built.push({ strokes, rings: frame && layer !== "hot" ? ringBoxes(some, zoom, frame) : [] });
    yield;
  }
  return built;
}

export class LineBuilding {
  linesOn(laid, cx) {
    const source = laid.source ?? laid;
    const isStretched = Boolean(this.isWheeling || this.isMoving || this.dive);
    return (layer, lines) => {
      const isRight = (one) => one?.source === source && areSame(one.lines, lines) && (isStretched || zoomOf(one.laid) === zoomOf(laid));
      const shown = this.linesShown.get(layer);
      if (!lines.length || isRight(shown)) this.linesWanted.delete(layer);
      else if (!isRight(this.linesWanted.get(layer))) this.linesWanted.set(layer, { source, laid, lines });
      if (cx) this.buildLines(cx);
      return lines.length && shown?.source === source && areSame(shown.lines, lines) ? shown.views : NO_LINES;
    };
  }

  buildLines(cx) {
    if (this.areLinesBuilding || !this.linesWanted.size) return;
    this.areLinesBuilding = true;
    cx.spawn(async (cx) => {
      const pause = pauseOn(cx);
      try {
        await pause();
        while (this.linesWanted.size) {
          const [layer, wanted] = this.linesWanted.entries().next().value;
          const steps = lineSteps(wanted, layer);
          let step = steps.next();
          while (!step.done && this.linesWanted.get(layer) === wanted) {
            await pause();
            step = steps.next();
          }
          if (this.linesWanted.get(layer) !== wanted) continue;
          this.linesWanted.delete(layer);
          this.linesShown.set(layer, { ...wanted, views: this.viewsOf(layer, step.value, cx) });
          cx.notify();
        }
      } finally {
        this.areLinesBuilding = false;
      }
    });
  }

  viewsOf(layer, built, cx) {
    const viewFor = (kind, View, index, parts) => {
      const key = `${layer}-${kind}-${index}`;
      const props = { layer, parts };
      if (this.lineViews.has(key)) this.lineViews.get(key).set_props(props);
      else this.lineViews.set(key, cx.new(View, props));
      return this.lineViews.get(key);
    };
    const rings = built.filter((one) => one.rings.length);
    return { strokes: built.map((one, index) => viewFor("strokes", StrokesView, index, one.strokes)), rings: rings.map((one, index) => viewFor("rings", RingsView, index, one.rings)) };
  }
}
