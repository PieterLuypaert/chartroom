import { Background, div, PathBuilder, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { bigFigures, cardsIn, endedHead, ghostsIn, heightOf, leftWords, nowWords, roomFor, runningWords, shareOf, stepAt, STEPS } from "./drawing-model.js";
import { seeChartButton, stopButton } from "./drawing.js";
import { grouped } from "./find.js";
import { ICONS, iconOf, plural, stopPress, thin } from "./ui-kit.js";

const SLIDE = { duration: 600, easing: "ease-out" };
const SEAM = 4;
const LIGHT = 64;
const GHOST_PACES = 4;
const REASON = 57;
const BUTTONS = 16;

const filesWords = (count, word = "file") => plural(count, word).replace(String(count), grouped(count));

const page = (room, most = room.width) => (children) => v_flex().id("drawing-screen").flex_1().min_h(0).items_center().justify_center().px(room.side).py(16).overflow_hidden()
  .child(v_flex().w_full().max_w(most).gap(18).children(children));

function head(t, room, { title, words, reason = "", actions = [] }) {
  return h_flex().gap(12).items_start()
    .child(v_flex().flex_1().min_w(0).gap(3)
      .child(div().truncate().text_size(room.isNarrow ? 18 : 22).line_height(room.isNarrow ? "24px" : "28px").font_semibold().text_color(t.foreground).child(title))
      .when(Boolean(reason), (el) => el.child(div().max_h(REASON).overflow_hidden().text_size(13).line_height("19px").text_color(t.blocked).child(reason)))
      .child(div().text_size(13).line_height("19px").text_color(t.muted).child(words)))
    .children(actions);
}

function button(t, { id, label, isSolid, tip, onClick }) {
  return div().id(id).h(32).px(14).flex_none().flex().items_center().rounded(8).text_size(12).cursor_pointer()
    .when(isSolid, (el) => el.bg(t.solid).text_color(t.solid_foreground))
    .when(!isSolid, (el) => el.border_1().border_color(t.border).text_color(t.foreground).hover((s) => s.bg(t.hover)))
    .tooltip(tip).on_mouse_down("left", stopPress).on_click((_e, cx) => onClick(cx)).child(label);
}

function rowsOf(room, cells) {
  const rows = [];
  for (let start = 0; start < cells.length; start += room.columns) {
    const row = cells.slice(start, start + room.columns);
    while (row.length < room.columns) row.push(div().flex_1().min_w(0));
    rows.push(h_flex().flex_none().gap(room.gap).children(row));
  }
  return rows;
}

function map(t, room, cells, over = null) {
  return div().id("drawing-map").relative().w_full().flex_none().h(heightOf(room, cells.length)).transition("height", SLIDE).overflow_hidden()
    .rounded(14).border_1().border_color(t.border).bg(t.background)
    .child(v_flex().p(room.pad).gap(room.gap).children(rowsOf(room, cells)))
    .when(Boolean(over), (el) => el.child(over));
}

function ghost(t, room, index) {
  const [from, to] = index % 2 ? [1, 0.35] : [0.35, 1];
  return div().id(`drawing-ghost-${index}`).flex_1().min_w(0).h(room.card).rounded(10).border_1().border_color(thin(t.foreground, "1c")).bg(thin(t.foreground, "0d"))
    .loop("opacity", { from, to, period: 2200 + (index % GHOST_PACES) * 300 });
}

function counting(t, room, progress) {
  return v_flex().absolute().inset_0().items_center().justify_center().rounded(13).bg(thin(t.background, "99"))
    .child(div().text_size(room.isNarrow ? 36 : 44).line_height(room.isNarrow ? "42px" : "50px").font_semibold().text_color(t.foreground).child(grouped(progress.done)))
    .child(div().text_size(13).text_color(t.muted).child(`of ${filesWords(progress.total, "code file")} read`));
}

function partCard(t, room, part, index, { isPaused, isShown }) {
  const isDone = part.done >= part.files;
  const isNow = part.isNow && !isDone && !isPaused;
  const edge = isNow ? thin(t.accent, "77") : isDone ? thin(t.accent, "55") : t.border;
  const mark = isDone ? svg(`${ICONS}/check.svg`).size(14).text_color(t.accent)
    : isNow ? svg(`${ICONS}/spinner.svg`).size(14).text_color(t.working).spin(900)
      : svg(iconOf(part)).size(14).text_color(t.muted);
  const count = part.done && !isDone ? `${grouped(part.done)} of ${filesWords(part.files)}` : filesWords(part.files);
  return div().id(`drawing-part-${index}`).relative().flex_1().min_w(0).h(room.card).rounded(10).border_1().border_color(edge).bg(t.chrome).overflow_hidden()
    .opacity(isShown ? 1 : 0).transition("opacity", { duration: 400, delay: index * 45, easing: "ease-out" })
    .child(div().id(`drawing-fill-${index}`).absolute().top(0).left(0).h_full().w(`${part.files ? Math.min(100, (100 * part.done) / part.files) : 0}%`).rounded(9)
      .bg(thin(isPaused ? t.working : t.accent, "1f")).transition("width", SLIDE))
    .child(h_flex().relative().size_full().px(12).gap(10).items_center()
      .child(div().size(26).flex_none().rounded(7).flex().items_center().justify_center().bg(isDone ? thin(t.accent, "2e") : t.raised).child(mark))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(13).font_semibold().text_color(t.foreground).child(part.label))
        .child(div().truncate().text_size(11.5).text_color(isDone || isNow ? t.muted : t.dim).child(count))));
}

function light(color, width) {
  const shape = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
  const half = (from, to) => globalThis.window.paint_path(shape(), Background.linear_gradient(90, from, to)).w(LIGHT / 2).h_full().flex_none();
  return h_flex().id("drawing-light").absolute().top(0).left(-LIGHT).w(LIGHT).h_full()
    .child(half(thin(color, "00"), thin(color, "b0"))).child(half(thin(color, "b0"), thin(color, "00")))
    .loop("left", { from: -LIGHT, to: Math.max(0, Math.round(width)), period: 3200 });
}

function bar(t, room, progress, isPaused) {
  const { index: at, part } = stepAt(progress);
  const across = room.width - SEAM * (STEPS.length - 1);
  const piece = (one, index) => {
    const width = across * one.share;
    const filled = index < at ? 1 : index === at ? part : 0;
    const isLive = index === at && !isPaused;
    return div().id(`drawing-piece-${one.step}`).relative().w(width).h(6).flex_none().rounded_full().bg(t.border).overflow_hidden()
      .child(div().id(`drawing-piece-fill-${one.step}`).absolute().top(0).left(0).h_full().w(`${filled * 100}%`).rounded_full().overflow_hidden().bg(isPaused ? t.working : t.accent).transition("width", SLIDE)
        .when(isLive && filled > 0, (el) => el.child(light(t.foreground, width * filled))))
      .when(isLive && filled === 0, (el) => el.child(light(t.accent, width)));
  };
  const label = (one, index) => div().w(across * one.share).flex_none().whitespace_nowrap().text_color(index === at ? t.foreground : index < at ? t.muted : t.dim).child(one.short);
  return v_flex().gap(7)
    .child(h_flex().gap(SEAM).children(STEPS.map(piece)))
    .when(!room.isNarrow, (el) => el.child(h_flex().gap(SEAM).text_size(11.5).children(STEPS.map(label))));
}

function howFar(t, room, progress, { left = "", lasted = "", isPaused = false }) {
  return v_flex().gap(8)
    .child(h_flex().gap(10).items_baseline()
      .child(div().flex_1().min_w(0).text_size(26).line_height("34px").font_semibold().text_color(t.foreground).child(`${Math.round(shareOf(progress) * 100)}%`))
      .when(Boolean(left), (el) => el.child(div().flex_none().text_size(13).text_color(t.foreground).child(left)))
      .when(Boolean(lasted), (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(lasted))))
    .child(bar(t, room, progress, isPaused));
}

const partCards = (t, room, progress, how) => cardsIn(progress.parts, room.most).map((part, index) => partCard(t, room, part, index, how));

export function drawingScreen({ t, size, name, progress, isShown, onStop, onSeeChart = null }) {
  const room = roomFor(size);
  const ghosts = () => Array.from({ length: ghostsIn(room) }, (_, index) => ghost(t, room, index));
  const isCounting = progress?.step === "scan" && progress.total > 0;
  return page(room)([
    head(t, room, {
      title: onSeeChart ? `Drawing ${name} again` : `Drawing the chart of ${name}`,
      words: nowWords(progress),
      actions: [...(onSeeChart ? [seeChartButton(t, onSeeChart)] : []), stopButton(t, onStop)],
    }),
    progress?.parts ? map(t, room, partCards(t, room, progress, { isPaused: false, isShown })) : map(t, room, ghosts(), isCounting ? counting(t, room, progress) : null),
    howFar(t, room, progress, { left: leftWords(progress), lasted: runningWords(progress) }),
    div().text_size(12).line_height("17px").text_color(t.dim).child(onSeeChart
      ? "Your own Claude does the work. The chart you had stays until this one is done, also when you stop."
      : "Your own Claude does the work. You can close the panel: it keeps drawing, and stopping keeps what is described."),
  ]);
}

export function endedScreen({ t, size, progress, isShown, canDraw, onDraw, onPick }) {
  const { title, kept, reason, lasted } = endedHead(progress);
  const room = roomFor({ width: size.width, height: size.height - BUTTONS - (reason ? REASON : 0) });
  return page(room)([
    head(t, room, { title, words: kept, reason }),
    map(t, room, partCards(t, room, progress, { isPaused: true, isShown })),
    howFar(t, room, progress, { lasted, isPaused: true }),
    h_flex().gap(8)
      .when(canDraw, (el) => el.child(button(t, { id: "draw", label: "Go on from here", isSolid: true, tip: "Your Claude describes only the rest (u)", onClick: onDraw })))
      .child(button(t, { id: "pick", label: "Pick another project", isSolid: false, tip: "Chart another project (p)", onClick: onPick })),
  ]);
}

export function bigScreen({ t, size, name, files, onDraw, onCancel }) {
  const room = roomFor(size);
  const figure = (one, index) => v_flex().flex_1().min_w(0).px(room.isNarrow ? 12 : 20).py(room.isNarrow ? 14 : 18).when(index > 0, (el) => el.border_l(1).border_color(t.border))
    .child(div().truncate().text_size(room.isNarrow ? 20 : 28).line_height(room.isNarrow ? "26px" : "34px").font_semibold().text_color(t.foreground).child(one.figure))
    .child(div().text_size(12.5).line_height("18px").text_color(t.muted).child(one.about));
  return page(room, 620)([
    head(t, room, { title: `${name} is a big one`, words: "Your Claude describes its files 40 at a time, four calls at once." }),
    h_flex().items_stretch().rounded(14).border_1().border_color(t.border).bg(t.background).children(bigFigures(files).map(figure)),
    div().text_size(13).line_height("19px").text_color(t.muted).child("You can stop at any time: what is described is kept, and drawing goes on from there."),
    h_flex().gap(8)
      .child(button(t, { id: "draw-big", label: "Draw it", isSolid: true, tip: "Your Claude starts drawing (↵)", onClick: onDraw }))
      .child(button(t, { id: "leave-big", label: "Not now", isSolid: false, tip: "Leave it for now (esc)", onClick: onCancel })),
  ]);
}
