import { impactChain, impactInSlices, impactOn, impactSection } from "./impact-model.js";
import { IMPACT_WAY_SETTING, IMPACT_DIRECT_SETTING, pauseOn, store } from "./shared.js";

const NOTE_MS = 2500;

export class Impact {
  toggleImpact(cx) {
    if (this.liveImpact()) return this.hideImpact(cx);
    if (this.selected) return this.showImpact(this.selected, cx);
    this.noteFor("Pick a card first: i lights what depends on it", cx);
  }

  showImpact(ref, cx) {
    const chart = this.chart;
    const asked = ++this.impactAsked;
    this.impact = { chart, source: ref, result: null };
    cx.notify();
    cx.spawn(async (cx) => {
      const result = await impactInSlices(chart, ref, { direction: this.impactDirection }, pauseOn(cx));
      if (asked !== this.impactAsked || chart !== this.chart) return;
      this.impact = { chart, source: ref, result };
      this.light(cx);
      cx.notify();
    });
  }

  hideImpact(cx) {
    this.impact = null;
    this.impactAsked += 1;
    this.light(cx);
    cx.notify();
  }

  liveImpact() {
    return this.impact?.chart === this.chart ? this.impact : null;
  }

  impactKept(level, what, work) {
    const result = this.liveImpact()?.result;
    if (!result) return null;
    if (!this.impactPlaced.has(result)) this.impactPlaced.set(result, new WeakMap());
    const placed = this.impactPlaced.get(result);
    if (!placed.has(level)) placed.set(level, new Map());
    const key = `${what}:${this.impactDirectOnly}`;
    if (!placed.get(level).has(key)) placed.get(level).set(key, work(result));
    return placed.get(level).get(key);
  }

  impactHere(level) {
    return this.impactKept(level, "on", (result) => {
      const chains = new Map();
      const chainOf = (ref) => {
        if (!chains.has(ref)) chains.set(ref, impactChain(this.chart, result, ref));
        return chains.get(ref);
      };
      return { ...impactOn(this.chart, level, result, { steps: this.impactDirectOnly ? 1 : Infinity }), chainOf };
    });
  }

  impactAsk(card, level) {
    const live = this.liveImpact();
    const isOn = live?.source === card.id;
    const ask = { isOn, counts: isOn ? live.result?.counts ?? null : null, onToggle: (cx) => (isOn ? this.hideImpact(cx) : this.showImpact(card.id, cx)) };
    if (!live?.result) return ask;
    if (isOn) {
      const section = this.impactKept(level, "section", (result) => impactSection(this.chart, level, result, { directOnly: this.impactDirectOnly }));
      return {
        ...ask,
        section,
        page: this.impactPaged?.section === section ? this.impactPaged.page : 0,
        onPage: (page, cx) => {
          this.impactPaged = { section, page };
          cx.notify();
        },
        isDirectOnly: this.impactDirectOnly,
        hovered: this.hovered,
        onDirection: (direction, cx) => this.turnImpact(direction, cx),
        onDirectOnly: (isDirectOnly, cx) => this.narrowImpact(isDirectOnly, cx),
        onRow: (row, cx) => this.pickKeepingImpact(row.id, cx),
        onElsewhere: (one, cx) => this.showLevel(this.chart.nodes.get(one.part)?.parent ?? null, `n:${one.part}`, cx, (cx) => this.explainSoon(cx)),
        onHoverRow: (id, isHovered, cx) => this.hover(id, isHovered, cx),
      };
    }
    const reached = this.impactHere(level)?.cards.get(card.id);
    if (!reached) return ask;
    const source = impactChain(this.chart, live.result, live.source).at(-1) ?? live.source;
    return { ...ask, affected: { source, steps: reached.steps, chain: impactChain(this.chart, live.result, reached.ref), isUsedBy: live.result.direction !== "uses", onBack: (cx) => this.backToImpactSource(cx) } };
  }

  turnImpact(direction, cx) {
    if (direction === this.impactDirection) return;
    this.impactDirection = direction;
    store(IMPACT_WAY_SETTING, direction);
    const live = this.liveImpact();
    if (live) this.showImpact(live.source, cx);
  }

  narrowImpact(isDirectOnly, cx) {
    this.impactDirectOnly = isDirectOnly;
    store(IMPACT_DIRECT_SETTING, isDirectOnly);
    this.light(cx);
    cx.notify();
  }

  pickKeepingImpact(id, cx) {
    if (this.selected !== id) this.light(cx);
    this.selected = id;
    this.explainSoon(cx);
    if (this.detailsFolded) this.foldDetails(false, cx);
    this.reveal(id);
    cx.notify();
  }

  backToImpactSource(cx) {
    const ref = this.liveImpact()?.source;
    if (!ref) return;
    const view = this.view(cx);
    if (view && [...view.level.inside, ...view.level.outside].some((card) => card.id === ref)) return this.pickKeepingImpact(ref, cx);
    const at = ref.startsWith("f:") ? this.chart.files.get(ref.slice(2))?.n ?? null : this.chart.nodes.get(ref.slice(2))?.parent ?? null;
    this.showLevel(at, ref, cx, (cx) => this.explainSoon(cx));
  }

  noteFor(words, cx) {
    const count = ++this.noteCount;
    this.statusNote = words;
    cx.notify();
    cx.timer.after(NOTE_MS, (cx) => {
      if (this.noteCount !== count) return;
      this.statusNote = "";
      cx.notify();
    });
  }
}
