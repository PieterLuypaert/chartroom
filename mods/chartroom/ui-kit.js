import { div, svg } from "gpui-kit";
import { h_flex, Scrollbar, v_flex, v_virtual_list } from "gpui-base";

// Herdr draws no asset reached through the link install.sh makes.
export const ICONS = "mods/workspace-chrome";

const KINDS = {
  ui: { word: "app", icon: "monitor" },
  service: { word: "server", icon: "terminal" },
  worker: { word: "background jobs", icon: "clock" },
  feature: { word: "feature", icon: "folder" },
  library: { word: "shared code", icon: "layers" },
  data: { word: "data", icon: "archive" },
  config: { word: "setup", icon: "settings" },
  test: { word: "tests", icon: "circle-check" },
  external: { word: "outside service", icon: "server" },
  file: { word: "file", icon: "file-text" },
  misc: { word: "other", icon: "folder" },
};

export const ROW_HEIGHT = 28;

export const kindOf = (card) => KINDS[card.kind] ?? KINDS.misc;

export const iconOf = (card) => `${ICONS}/${kindOf(card).icon}.svg`;

export const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const thin = (color, alpha) => (/^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : color);

// Herdr scales a mod's sizes with its zoom.
export const TYPE = { read: 13, readLine: "20px", strong: 13, label: 12, labelLine: "16px", small: 11 };

export const stopPress = (_e, cx) => cx.stop_propagation();

export const keyHint = (key, color) => div().flex_none().text_size(TYPE.small).font_medium().text_color(color).child(key);

export const heading = (t, words) => div().px(8).pt(8).pb(2).text_size(TYPE.small).font_medium().text_color(t.muted).child(words);

const LONGEST_CHAIN = 6;

export function chainWords(chain) {
  if (chain.length <= LONGEST_CHAIN) return chain.join(" → ");
  return [...chain.slice(0, 2), `… ${chain.length - 4} more …`, ...chain.slice(-2)].join(" → ");
}

const MOST_ROWS = 60;
const BOX_ROWS = { least: 2.5, most: 10.5 };
const BESIDE_BOX = 2 * ROW_HEIGHT;

export const boxRowsIn = (height) => Math.min(BOX_ROWS.most, Math.max(BOX_ROWS.least, Math.floor((height - BESIDE_BOX) / ROW_HEIGHT - 0.5) + 0.5));

export function section(t, { title, ends, side, of, boxRows, onPick }) {
  if (!ends.length) return [];
  const rows = ends.length > MOST_ROWS ? [rowsBox(t, { ends, side, of, boxRows, onPick })]
    : ends.map((end) => endRow(t, end, side).on_click((_e, cx) => onPick(end.card, false, cx)));
  return [heading(t, `${title}  ${ends.length}`), ...rows];
}

const endRow = (t, { card, line }, side) => h_flex().id(`${side}-${card.id}`).min_h(ROW_HEIGHT).flex_none().px(8).gap(8).items_center().rounded(7)
  .cursor_pointer().hover((s) => s.bg(t.hover))
  .child(svg(iconOf(card)).size(13).flex_none().text_color(t.muted))
  .child(div().flex_none().max_w(170).truncate().child(card.label))
  .child(div().flex_1().min_w(0).truncate().text_size(TYPE.label).text_color(t.dim).child(line.labels.join(" · ") || plural(line.weight, "link")));

function rowsBox(t, { ends, side, of, boxRows, onPick }) {
  const id = `${side}-rows-${of}`;
  const rows = v_virtual_list(id, ends.length, ROW_HEIGHT, (index) => ends[index].card.id,
    (range) => ends.slice(range.start, range.end).map((end) => endRow(t, end, side).w_full()))
    .size_full()
    .on_item_click((key, cx) => onPick(ends.find(({ card }) => card.id === key).card, false, cx));
  return v_flex().id(`${side}-box`).relative().flex_none().h(boxRows * ROW_HEIGHT)
    .on_scroll_wheel((_e, cx) => cx.stop_propagation())
    .child(rows)
    .child(Scrollbar.vertical(id).absolute().inset_0());
}
