import { div, image, svg } from "gpui-kit";
import { h_flex, Popup } from "gpui-base";
import { home, layout, spaces } from "herdr";
import { searchBox } from "./search-box.js";
import { projectList } from "./projects.js";
import { drawMenu, endedWords } from "./drawing.js";
import { isUnfinished, undescribedIn } from "./drawing-model.js";
import { bigScreen, drawingScreen, endedScreen, firstScreen, lookingNote } from "./drawing-screen.js";
import { BUTTON, ICONS, find, panel, isTab, baseName, canDrawIn, isHalfRead, location, placeInView } from "./shared.js";

const SHORT_HEADER = 420;
// An image through the link install.sh makes draws; an SVG through it does not.
const ICON = "mods/chartroom/icons/chart.png";

export class HeaderView {
  body(t, view, cx) {
    if (view) return this.chartBody(t, view, cx);
    const { size, progress } = this;
    const name = this.chart?.name ?? baseName(this.big?.folder ?? this.folder ?? this.place?.cwd ?? "");
    if (this.isDrawing) return drawingScreen({ t, size, name, progress, isShown: this.arePartsShown(cx), onStop: (cx) => this.stop(cx), onSeeChart: this.chart ? (cx) => this.showOldChart(true, cx) : null });
    if (this.big) return bigScreen({ t, size, name, files: this.big.files, onDraw: (cx) => this.draw(cx, { isAgreed: true }), onCancel: (cx) => this.leaveBig(cx) });
    const onPick = (cx) => {
      this.handle.focus();
      this.togglePicker(cx);
    };
    const place = placeInView(this);
    if (place?.cwd && (!this.isChecked || (isHalfRead(this) && !this.error))) return lookingNote(t);
    if (this.isChecked && isUnfinished(progress)) return endedScreen({ t, size, progress, isShown: this.arePartsShown(cx), canDraw: canDrawIn(this), onDraw: (cx) => this.draw(cx), onPick });
    return firstScreen({ t, size, name, place, reason: place?.cwd ? endedWords(progress, this.log) : "", isStarting: Boolean(this.isStarting), onDraw: (cx) => this.draw(cx), onPick });
  }

  arePartsShown(cx) {
    const drawing = this.progress?.parts ? this.progress.startedAt : null;
    if (drawing && this.partsShownOf !== drawing) cx.spawn(async (cx) => {
      this.partsShownOf = drawing;
      cx.notify();
    });
    return Boolean(drawing) && this.partsShownOf === drawing;
  }

  button(t) {
    const space = spaces().find((one) => one.active);
    const shown = space?.tabs.find((tab) => tab.active)?.id;
    const isOn = Boolean(space && shown && this.fullSizeTab(space) === shown);
    if (shown && !isOn) this.back.set(space.id, shown);
    const isLast = find(layout(), "tabs-row")?.children?.at(-1)?.id === BUTTON;
    return h_flex().size_full().pr(isLast ? 10 : 3).items_center().justify_end().bg(t.chrome).border_b(1).border_color(t.border)
      .child(h_flex().id(BUTTON).h(26).px(8).gap(5).flex_none().items_center().rounded(6).text_size(12)
        .bg(isOn ? t.selected : t.chrome).text_color(isOn ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).cursor_pointer()
        .tooltip(isOn ? (this.tabBefore(space) ? "Back to the tab before (⌥⌘F)" : "Chartroom, full size") : `Chartroom, full size (⌥⌘F)${panel() ? " · beside the terminals: ⌥⇧⌘F" : ""}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => this.toggleFullSize())
        .child(image(ICON).w(16).h(16).flex_none()).child("Chartroom"));
  }

  iconButton(t, id, icon, tip, action) {
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip).on_click(action).child(icon);
  }

  lastDrawing() {
    if (!this.chart || this.isDrawing || this.isStarting) return "";
    return this.whyNotBegun() || (this.progress && this.progress.step !== "stopped" ? endedWords(this.progress, this.log) : "");
  }

  isBehind() {
    return Boolean(this.changed && (this.changed.commits > 0 || this.changed.files > 0)) || undescribedIn(this.chart, this.progress) > 0;
  }

  headerRows(t, view) {
    if (this.isHome) return isTab() ? [] : [this.homeHeader(t)];
    return [this.header(t, view), ...(view && !this.isWide() ? [this.trail(t, view.level)] : [])];
  }

  homeHeader(t) {
    return h_flex().h(42).flex_none().pl(16).pr(8).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().flex_none().font_semibold().child("Chartroom"))
      .child(div().flex_1())
      .child(this.hideButton(t));
  }

  homeButton(t, isInside) {
    const isShort = this.size.width < SHORT_HEADER;
    return h_flex().id("home-button").flex_none().h(24).pl(isInside ? 8 : 0).pr(isShort ? 0 : 4).gap(2).items_center().rounded(6).font_semibold().cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip("Home: your latest charts (h)")
      .on_click((_e, cx) => {
        this.goHome(cx);
        cx.notify();
      })
      .when(!isInside, (el) => el.child(svg(`${ICONS}/chevron-left.svg`).size(14).flex_none().text_color(t.muted)))
      .when(!isShort, (el) => el.child("Chartroom"));
  }

  hideButton(t) {
    return this.iconButton(t, "hide", svg(`${ICONS}/x.svg`).size(14), "Close (esc)", () => this.hide());
  }

  header(t, view) {
    const isWide = Boolean(view) && this.isWide();
    const isInside = isWide && view.level.focus !== null;
    const canUpdate = Boolean(this.chart) && !this.isDrawing && canDrawIn(this);
    const isOwn = this.kind === "chartroom";
    return h_flex().h(42).flex_none().pl(8).pr(8).gap(8).items_center().border_b(1).border_color(t.border)
      .child(this.homeButton(t, isInside))
      .when(isInside, (el) => el.child(this.upButton(t)))
      .child(this.projectButton(t, isInside))
      .when(isInside, (el) => el.child(h_flex().id("path").flex_shrink_1().min_w(0).gap(4).items_center().text_size(12).children(this.crumbs(t, view.level.trail, 1))))
      .when(Boolean(view) && !isWide, (el) => el.child(this.search(t)))
      .child(div().flex_1())
      .when(this.isReading && Boolean(this.chart), (el) => el.child(svg(`${ICONS}/spinner.svg`).size(13).flex_none().text_color(t.muted).spin(900)))
      .when(isWide, (el) => el.child(this.search(t, true)))
      .when(canUpdate, (el) => el.child(this.updateButton(t, isOwn)))
      .when(isWide, (el) => el.child(this.detailsToggle(t)))
      .when(!isTab() && Boolean(this.place?.cwd), (el) => el.child(this.iconButton(t, "full-size", svg(`${ICONS}/square.svg`).size(13), "Full size, in a tab of its own (f)", () => this.openFullSize())))
      .when(!isTab(), (el) => el.child(this.hideButton(t)));
  }

  updateButton(t, isOwn) {
    const isBehind = this.isBehind();
    const update = h_flex().id("redraw").flex_none().h_full().px(8).gap(5).items_center().rounded(6).when(isOwn, (el) => el.rounded_r(0))
      .text_color(isBehind ? t.accent : t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .tooltip(isOwn ? "Update the chart with your Claude: only what changed (u)" : "Draw the chart with your Claude (u)")
      .on_click((_e, cx) => this.draw(cx))
      .child(div().text_size(14).child("↻")).child(isOwn ? "Update" : "Draw");
    return h_flex().flex_none().h(26).items_center().rounded(6).text_size(12)
      .when(isBehind, (el) => el.border_1().border_color(t.accent))
      .child(update)
      .when(isOwn, (el) => el.child(drawMenu({
        t,
        isOpen: this.isDrawMenuOpen,
        cursor: this.drawMenuCursor,
        list: this.drawMenuList,
        onOpen: (isOpen, cx) => this.openDrawMenu(isOpen, cx),
        onPick: (id, cx) => this.pickDrawWay(id, cx),
        onKey: (e, cx) => this.drawMenuKey(e, cx),
      })));
  }

  search(t, isAtRight = false) {
    return searchBox({
      t,
      isAtRight,
      field: this.searchField,
      isOpen: this.isSearching,
      query: this.searchField.value(),
      found: this.found,
      cursor: this.foundCursor,
      width: Math.max(220, Math.min(420, this.size.width - 32)),
      scroll: this.foundScroll,
      onOpen: (cx) => this.openSearch(cx),
      onPick: (one, cx) => this.jumpTo(one, cx),
      onMove: (by, cx) => this.moveFound(by, cx),
      onClose: (cx) => this.closeSearch(cx),
    });
  }

  projectButton(t, isInside = false) {
    const label = this.chart?.name ?? (this.place?.cwd ? baseName(this.place.cwd) : "No project");
    const tip = this.pinned ? `Charting ${this.pinned.folder}: pick another (p)` : "Charting the focused space's project: pick another (p)";
    const pressed = (el, id, words, action) => el.id(id).items_center().cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(words).on_click(action);
    const onList = (_e, cx) => this.togglePicker(cx);
    const frame = h_flex().min_w(0).max_w(220).h(24).rounded(6).border_1()
      .border_color(this.isPicking ? t.accent : t.border).text_size(11.5).text_color(this.isPicking ? t.foreground : t.muted);
    const name = [
      ...(this.pinned ? [svg(`${ICONS}/pin.svg`).size(11).flex_none()] : []),
      div().min_w(0).truncate().child(label),
    ];
    const chevron = svg(`${ICONS}/chevron-down.svg`).size(11).flex_none();
    const button = isInside
      ? frame
        .child(pressed(h_flex().min_w(0).h_full().px(6).gap(4).rounded(5).rounded_r(0), "trail-0", "To the top level", (_e, cx) => this.goTo(null, cx)).children(name))
        .child(pressed(h_flex().flex_none().h_full().px(5).rounded(5).rounded_l(0).border_l(1).border_color(t.border), "project", tip, onList).child(chevron))
      : pressed(frame.px(6).gap(4), "project", tip, onList).children([...name, chevron]);
    return Popup.new("project-list", button).flex_shrink_1().min_w(0).max_w(220).anchor("top_left").when(this.isPicking, (el) => el.content(this.picker(t)));
  }

  picker(t) {
    const followed = location().cwd;
    return projectList({
      t,
      projects: this.projects(),
      cursor: this.cursor,
      charted: this.charted,
      pinned: this.pinned,
      focused: followed ? baseName(followed) : null,
      home: home(),
      width: Math.max(260, Math.min(440, this.size.width - 32)),
      scroll: this.projectScroll,
      onRow: (row, cx) => this.onRow(row, cx),
      onClose: (cx) => this.isPicking && this.togglePicker(cx),
    });
  }

  upButton(t) {
    return this.iconButton(t, "up", svg(`${ICONS}/chevron-left.svg`).size(14), "Up a level (⌫)", (_e, cx) => this.up(cx));
  }

  crumbs(t, steps, from = 0) {
    const isInHeader = from > 0;
    return steps.slice(from).flatMap((step, offset) => {
      const index = from + offset;
      const isHere = index === steps.length - 1;
      const crumb = div().id(`trail-${index}`).min_w(0).truncate().px(4).py(1).rounded(5)
        .when(isHere, (el) => (isInHeader ? el.flex_shrink(this.isSearching ? 0.01 : 0).max_w(240) : el.flex_1()).font_medium().text_color(t.foreground))
        .when(!isHere, (el) => (isInHeader ? el.flex_shrink(4).tooltip(step.label) : el.flex_none()).max_w(120).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.goTo(step.part, cx)))
        .child(step.label);
      return index === 0 ? [crumb] : [svg(`${ICONS}/chevron-right.svg`).size(11).flex_none().text_color(t.dim), crumb];
    });
  }

  trail(t, level) {
    return h_flex().h(34).flex_none().min_w(0).px(10).gap(4).items_center().border_b(1).border_color(t.border).text_size(12)
      .when(level.focus !== null, (el) => el.child(this.upButton(t)))
      .children(this.crumbs(t, level.trail))
      .child(this.detailsToggle(t));
  }
}
