import { setShared, shared } from "herdr";
import { listOn, wordsOnCards } from "./changes-model.js";

const HIDDEN = "chartroom.changesHidden";

export class Changes {
  areChangesOn() {
    return Boolean(this.chart?.changes.length) && shared(HIDDEN) !== true && !this.liveImpact();
  }

  changesOn(level) {
    return this.areChangesOn() ? wordsOnCards(this.chart, level) : null;
  }

  changesAsk(level) {
    const list = listOn(this.chart, level);
    if (!list.count) return null;
    return {
      ...list,
      isOn: this.areChangesOn(),
      onToggle: (cx) => this.toggleChanges(cx),
      onRow: (row, cx) => this.showChange(row, cx),
    };
  }

  showChange({ part, path }, cx) {
    const ref = `f:${path}`;
    if (part === this.focus) return this.pickKeepingImpact(ref, cx);
    this.showLevel(part, ref, cx, (cx) => {
      this.light(cx);
      this.explainSoon(cx);
    });
  }

  toggleChanges(cx) {
    setShared(HIDDEN, this.areChangesOn());
    if (this.liveImpact()) this.hideImpact(cx);
    cx.notify();
  }
}
