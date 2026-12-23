import { pickerRows } from "./projects.js";
import { ZOOM_STEP, isTab } from "./shared.js";

export class Keys {
  onKey(e, cx) {
    if (this.isModelOpen || this.isDrawMenuOpen) return;
    if (this.isSearching) {
      if (this.searchKey(e.key, cx)) {
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }
    if (this.isTyping) {
      if (e.key === "escape") {
        this.handle.focus();
        cx.stop_propagation();
      }
      return;
    }
    const m = e.modifiers ?? {};
    if (m.platform || m.control || m.alt) return;
    // On an AZERTY keyboard `/` takes shift.
    const k = e.key_char === "/" ? "/" : m.shift && e.key === "u" ? "U" : e.key;
    if (this.isPicking ? this.pickerKey(k, cx) : this.chartKey(k, cx)) {
      cx.stop_propagation();
      cx.notify();
    }
  }

  searchKey(k, cx) {
    if (k === "down" || k === "up") this.moveFound(k === "down" ? 1 : -1, cx);
    else if (k === "escape") this.closeSearch(cx);
    else return false;
    return true;
  }

  moveFound(by, cx) {
    this.foundCursor = Math.max(0, Math.min(this.found.length - 1, this.foundCursor + by));
    if (this.found.length > 0) this.foundScroll.scroll_to_item(this.foundCursor);
    cx.notify();
  }

  pickerKey(k, cx) {
    const rows = pickerRows(this.projects());
    if (k === "down" || k === "up") {
      this.cursor = Math.min(rows.length - 1, Math.max(0, this.cursor + (k === "down" ? 1 : -1)));
      this.showPicked();
    } else if (k === "enter" && rows[this.cursor]) this.onRow(rows[this.cursor], cx);
    else if (k === "escape" || k === "p") this.togglePicker(cx);
    else return false;
    return true;
  }

  chartKey(k, cx) {
    const view = this.chart && !this.isChartHidden() ? this.view(cx) : null;
    if (view && (k === "down" || k === "right" || k === "up" || k === "left")) {
      this.step(view, k === "down" || k === "right" ? 1 : -1);
      this.light(cx);
      this.explainSoon(cx);
    }
    else if (!view && this.big && !this.isDrawing && (k === "enter" || k === "escape")) {
      if (k === "enter") this.draw(cx, { isAgreed: true });
      else this.leaveBig(cx);
    }
    else if (k === "escape" && this.isChartHidden()) this.showOldChart(true, cx);
    else if (view && k === "U" && this.isDrawnFromScratch()) this.showOldChart(false, cx);
    else if (view && k === "enter") this.open(this.cardOf(view, this.selected), cx);
    else if (view && k === "backspace") this.up(cx);
    else if (view && k === "i") this.toggleImpact(cx);
    else if (view && k === "o") this.openFile(this.cardOf(view, this.selected), null, cx);
    else if (k === "escape" && this.isAskingAgain) this.dropAgain(cx);
    else if (k === "escape" && this.liveImpact()) this.hideImpact(cx);
    else if (k === "escape") {
      if (!view || !this.up(cx)) {
        if (isTab()) return false;
        this.hide();
      }
    } else if (k === "p") this.togglePicker(cx);
    else if (view && k === "/") this.openSearch(cx);
    else if (k === "f" && !isTab()) this.openFullSize();
    else if (k === "u") this.draw(cx);
    else if (view && k === "U" && this.canDrawAgain()) this.askAgain(cx);
    else if (k === "s") this.stop(cx);
    else if (view && k === "a" && this.folder && !this.place?.on) this.question.focus();
    else if (view && k === "m" && this.folder && !this.place?.on) this.openModels(true, cx);
    else if (view && k === "d") this.foldDetails(!this.detailsFolded, cx);
    else if (view && k === "e") {
      if (this.explanation?.status !== "asking" && this.explanation?.status !== "done") this.explainSoon(cx, true);
    }
    else if (view?.laid && (k === "-" || k === "=" || k === "+")) this.zoomTo(this.zoomNow() * (k === "-" ? 1 / ZOOM_STEP : ZOOM_STEP), cx);
    else if (view?.laid && k === "0") this.zoomTo(null, cx);
    else return false;
    return true;
  }
}
