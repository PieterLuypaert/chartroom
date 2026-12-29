import { searchChart, searchIndexInSlices } from "./search.js";
import { pauseOn } from "./shared.js";

export class Finding {
  openSearch(cx) {
    this.indexSoon(cx);
    Object.assign(this, { isSearching: true, found: [], foundCursor: 0 });
    this.searchField.set_value("");
    this.searchField.focus();
    cx.notify();
  }

  closeSearch(cx) {
    this.isSearching = false;
    this.handle.focus();
    cx.notify();
  }

  leaveSearch(cx) {
    if (!this.isSearching) return;
    this.isSearching = false;
    cx.notify();
  }

  searchFor(cx) {
    if (!this.chart || !this.isSearching || this.indexedChart !== this.chart) return;
    this.found = searchChart(this.searchIndex, this.searchField.value());
    this.foundCursor = 0;
    if (this.found.length > 0) this.foundScroll.scroll_to_item(0);
    cx.notify();
  }

  indexSoon(cx) {
    const chart = this.chart;
    if (!chart || this.indexedChart === chart || this.indexing === chart) return;
    this.indexing = chart;
    cx.spawn(async (cx) => {
      const index = await searchIndexInSlices(chart, pauseOn(cx));
      if (this.indexing === chart) this.indexing = null;
      if (this.chart !== chart) return;
      Object.assign(this, { searchIndex: index, indexedChart: chart });
      this.searchFor(cx);
    });
  }

  jumpTo(one, cx) {
    if (!one || !this.chart) return;
    this.closeSearch(cx);
    const focus = one.focus !== null && this.chart.nodes.has(one.focus) ? one.focus : null;
    if (focus === this.focus && this.isLevelShown() && !this.dive) {
      this.levelAsked += 1;
      this.leaveFor({ focus, selected: one.ref });
      return this.pickKeepingImpact(one.ref, cx);
    }
    this.showLevel(focus, one.ref, cx, (cx) => {
      this.light(cx);
      this.explainSoon(cx);
      if (this.detailsFolded) this.foldDetails(false, cx);
    });
  }
}
