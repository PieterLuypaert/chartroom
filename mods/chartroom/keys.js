import { isUnfinished } from "./drawing-model.js";
import { keyColumns } from "./keys-model.js";
import { chartNote, keysButton, stepButtons } from "./keys-view.js";
import { pickerRows } from "./projects.js";
import { ZOOM_STEP, isFar, isTab } from "./shared.js";

export class Keys {
  onKey(e, cx) {
    if (this.isModelOpen || this.isDrawMenuOpen || this.isSaveMenuOpen) return;
    if (this.isSearching) {
      if (this.searchKey(e.key, cx)) {
        cx.stop_propagation();
        cx.notify();
      }
      return;
    }
    if (this.isTyping && !this.isHome) {
      if (e.key === "escape") {
        this.handle.focus();
        cx.stop_propagation();
      }
      return;
    }
    const m = e.modifiers ?? {};
    if (m.platform || m.control || m.alt) return;
    // On an AZERTY keyboard `/` takes shift, and `?` is not on its key.
    const k = e.key_char === "/" || e.key_char === "?" ? e.key_char : m.shift && ["u", "c", "b"].includes(e.key) ? e.key.toUpperCase() : e.key;
    if (this.listKey(k, cx) || (this.isHome ? this.homeKeyPressed(k, cx) : this.isPicking ? this.pickerKey(k, cx) : this.chartKey(k, cx))) {
      cx.stop_propagation();
      cx.notify();
    }
  }

  listKey(k, cx) {
    const wasOpen = Boolean(this.isKeysOpen);
    this.isKeysOpen = k === "?" && !wasOpen && !this.isPicking;
    if (this.isKeysOpen !== wasOpen) cx.notify();
    return this.isKeysOpen || (wasOpen && (k === "?" || k === "escape"));
  }

  overChart(t, view) {
    return [
      ...(this.statusNote ? [chartNote(t, this.statusNote)] : []),
      keysButton({
        t,
        columns: this.isKeysOpen ? keyColumns(this.keyState(view)) : null,
        size: this.size,
        onPress: (_e, cx) => this.keepPress(cx),
        onOpen: (isOpen, cx) => {
          this.isKeysOpen = isOpen;
          cx.notify();
        },
      }),
      ...(view ? this.stepsBeside(t) : []),
    ];
  }

  stepsBeside(t) {
    const [canGoBack, canGoForward] = [this.canTravel(-1), this.canTravel(1)];
    if (!canGoBack && !canGoForward) return [];
    return [stepButtons({ t, canGoBack, canGoForward, onPress: (_e, cx) => this.keepPress(cx), onGo: (by, cx) => this.travel(by, cx) })];
  }

  keepPress(cx) {
    this.handle.focus();
    cx.stop_propagation();
  }

  keyState(view) {
    const card = view ? this.cardOf(view, this.selected) : null;
    const canAsk = Boolean(this.folder) && !isFar(this);
    const canDrawAgain = this.canDrawAgain();
    return {
      isHome: Boolean(this.isHome),
      canAsk,
      canDrawAgain,
      hasView: Boolean(view),
      hasChart: Boolean(this.chart),
      isTab: isTab(),
      hasFullSize: !isTab() && Boolean(this.place?.cwd),
      isBig: Boolean(this.big),
      isOwn: this.kind === "chartroom",
      isDrawing: this.isDrawing,
      isUnfinished: isUnfinished(this.progress),
      canDraw: Boolean(this.place?.cwd) && !this.place.on,
      isDrawnOver: this.isDrawnOver(),
      isAskingAgain: this.isAskingAgain && canDrawAgain,
      isInside: Boolean(view) && view.level.focus !== null,
      canGoBack: this.canTravel(-1),
      canGoForward: this.canTravel(1),
      isImpactOn: Boolean(this.liveImpact()),
      hasCard: Boolean(card),
      hasChanges: Boolean(view && this.chart.changes.length),
      areChangesOn: Boolean(view) && this.areChangesOn(),
      hasZoom: Boolean(view?.laid?.lines),
      canSavePicture: this.canSavePicture(view),
      canSavePage: this.canSavePage(view),
      isAskingPage: this.isAskingPage(),
      canGoInside: Boolean(card?.isOpenable),
      canOpenFile: card?.kind === "file" && Boolean(this.editorPlace()),
      canExplain: Boolean(card) && canAsk && this.explanation?.status !== "asking" && this.explanation?.status !== "done",
      areDetailsFolded: this.detailsFolded,
    };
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
    else if (view && k === "U" && this.isDrawnOver()) this.showOldChart(false, cx);
    else if (view && k === "enter") this.open(this.cardOf(view, this.selected), cx);
    else if (view && k === "backspace") this.up(cx);
    else if (view && (k === "b" || k === "B")) this.travel(k === "b" ? -1 : 1, cx);
    else if (view && k === "i") this.toggleImpact(cx);
    else if (view && k === "w" && this.chart.changes.length) this.toggleChanges(cx);
    else if (view && k === "o") this.openFile(this.cardOf(view, this.selected), null, cx);
    else if (k === "escape" && this.isAskingAgain) this.dropAgain(cx);
    else if (view && k === "escape" && this.isAskingPage()) this.dropPage(cx);
    else if (k === "escape" && this.liveImpact()) this.hideImpact(cx);
    else if (k === "escape") {
      if (!view || !this.up(cx)) {
        if (isTab()) return false;
        this.hide();
      }
    } else if (k === "p") this.togglePicker(cx);
    else if (k === "h") this.goHome(cx);
    else if (view && k === "/") this.openSearch(cx);
    else if (k === "f" && !isTab()) this.openFullSize();
    else if (k === "u") this.draw(cx);
    else if (view && k === "U" && this.canDrawAgain()) this.askAgain(cx);
    else if (k === "s") this.stop(cx);
    else if (view && k === "a" && this.folder && !isFar(this)) {
      if (this.detailsFolded) this.foldDetails(false, cx);
      this.question.focus();
    }
    else if (view && k === "m" && this.folder && !isFar(this)) {
      if (this.detailsFolded) this.foldDetails(false, cx);
      this.openModels(true, cx);
    }
    else if (view && k === "d") this.foldDetails(!this.detailsFolded, cx);
    else if (view && k === "e") {
      if (this.explanation?.status !== "asking" && this.explanation?.status !== "done") this.explainSoon(cx, true);
    }
    else if (view?.laid && (k === "-" || k === "=" || k === "+")) this.zoomTo(this.zoomNow() * (k === "-" ? 1 / ZOOM_STEP : ZOOM_STEP), cx);
    else if (view?.laid && k === "0") this.fitLevel(cx);
    else if (view?.laid && k === "c") this.savePicture(cx);
    else if (view && k === "C") this.askPage(cx);
    else return false;
    return true;
  }
}
