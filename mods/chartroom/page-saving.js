import { exec, notify, pickFolder, readTextFile, theme, writeTextFile } from "herdr";
import { cursorAfter, NO_ROW } from "./dropdown.js";
import { DROP_PARTS, MAKE_PARTS_FOLDER, PUT_PAGE } from "./find.js";
import { elkLevel } from "./layout.js";
import { levelInSlices } from "./level-model.js";
import { cardNumbers, listedLevelOf, pageInSlices, pageWords, partsWithLevel } from "./page.js";
import { liveLevelInSlices } from "./picture.js";
import { iconsFor, markFor, pictureName, projectKeyOf, tellSaved } from "./saving.js";
import { SAVE_WAYS } from "./saving-view.js";
import { pauseOn } from "./shared.js";
import { plural } from "./ui-kit.js";

const DIRECTION = "RIGHT";
const MOST_AT_ONCE = 6;
// Linux takes no program argument over 128 KiB, and a letter takes up to three bytes.
const BATCH_LENGTH = 42 * 1024;
// Herdr reads files up to 1 MiB, and a letter takes up to three bytes.
export const PART_LENGTH = 300 * 1024;

export function batchesOf(levels, most = MOST_AT_ONCE, longest = BATCH_LENGTH) {
  const batches = [];
  let room = 0;
  for (const one of levels) {
    if (!batches.length || batches.at(-1).length >= most || one.length > room) {
      batches.push([]);
      room = longest;
    }
    batches.at(-1).push(one);
    room -= one.length;
  }
  return batches;
}

export function partsOf(text, length = PART_LENGTH) {
  const parts = [];
  for (let at = 0; at < text.length; ) {
    let end = Math.min(text.length, at + length);
    if (/[\ud800-\udbff]/.test(text[end - 1]) && end < text.length) end += 1;
    parts.push(text.slice(at, end));
    at = end;
  }
  return parts;
}

const nonceOf = () => Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 8)).join("");

const shell = async (script, ...args) => {
  const result = await exec("sh", ["-c", script, "page", ...args]);
  if (result.code !== 0) throw new Error(result.stderr.trim() || `sh ended with ${result.code}`);
  return result.stdout.trim();
};

export class PageSaving {
  canSavePage(view) {
    return Boolean(view && this.chart) && !this.savingPage;
  }

  isAskingPage() {
    return Boolean(this.pageAsked) && this.pageAsked.chart === this.chart && !this.savingPage;
  }

  askPage(cx) {
    if (!this.canSavePage(this.view())) return;
    this.isAskingAgain = false;
    this.pageAsked = { chart: this.chart, words: pageWords(this.chart) };
    cx.notify();
  }

  dropPage(cx) {
    this.pageAsked = null;
    cx.notify();
  }

  savePage(cx) {
    if (!this.isAskingPage()) return;
    const { chart } = this;
    const project = projectKeyOf(this);
    const saving = { name: chart.name, done: 0, total: partsWithLevel(chart).length };
    Object.assign(this, { pageAsked: null, savingPage: saving });
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const folder = await pickFolder({ prompt: "Save here" });
        if (folder) await this.writePage({ t: { ...theme() }, chart, project, saving, folder }, cx);
      } catch (error) {
        notify({ title: "Chartroom", body: `The web page could not be saved: ${error.message ?? error}`, level: "error" });
      } finally {
        this.savingPage = null;
        cx.notify();
      }
    });
  }

  async writePage({ t, chart, project, saving, folder }, cx) {
    const pause = pauseOn(cx);
    const [view, style] = await Promise.all(["view.js", "style.css"].map(async (name) => {
      const path = await this.script(`page/${name}`);
      const text = await readTextFile(path);
      if (text === null) throw new Error(`there is no ${path}: run install.sh again`);
      return text;
    }));
    const drawn = await this.drawLevels({ t, chart, saving, pause }, cx);
    const mark = markFor([project, chart.name, "web page"]);
    const html = await pageInSlices({ t, chart, ...drawn, view, style, savedAt: Date.now(), mark, nonce: nonceOf() }, pause);
    const path = await this.putPage(html, `${folder}/${pictureName([chart.name, "chart"])}`, mark);
    const listed = drawn.levels.filter((one) => !one.isDrawn).length;
    tellSaved("Saved as a web page", path, folder, listed ? `, ${plural(listed, "level")} as a list` : "");
  }

  async drawLevels({ t, chart, saving, pause }, cx) {
    const wanted = [];
    for (const [index, part] of partsWithLevel(chart).entries()) {
      await pause();
      const level = await levelInSlices(chart, part, pause);
      const asked = elkLevel(String(index), level, DIRECTION);
      wanted.push({ level, asked, length: JSON.stringify(asked).length });
    }
    const icons = await iconsFor(wanted.flatMap(({ level }) => [...level.inside, ...level.outside]));
    const { cards, numberOf } = cardNumbers();
    const levels = [];
    let failure = null;
    for (const batch of batchesOf(wanted)) {
      const layouts = await this.layoutsOf(batch);
      for (const { level, asked } of batch) {
        const elk = layouts[asked.key] ?? { error: "ELK sent no layout for it" };
        const isDrawn = !elk.error;
        if (!isDrawn) {
          failure ??= elk.error;
          console.log(`chartroom: ${level.trail.at(-1).label} is a list on the web page: ${elk.error}`);
        }
        levels.push({ level, isDrawn, drawn: isDrawn ? await liveLevelInSlices({ t, level, elk, direction: DIRECTION, icons, numberOf }, pause) : listedLevelOf(level, numberOf) });
        saving.done += 1;
        cx.notify();
        await pause();
      }
      if (batch.length > 1 && !levels.some((one) => one.isDrawn)) throw new Error(failure);
    }
    if (!levels.some((one) => one.isDrawn)) throw new Error(failure);
    return { levels, cards, icons };
  }

  async layoutsOf(batch) {
    try {
      return await this.laidByElk(batch.map((one) => one.asked));
    } catch (error) {
      if (batch.length === 1) return { [batch[0].asked.key]: { error: error.message ?? String(error) } };
      const layouts = {};
      for (const one of batch) Object.assign(layouts, await this.layoutsOf([one]));
      return layouts;
    }
  }

  async putPage(html, base, mark) {
    const parts = await shell(MAKE_PARTS_FOLDER);
    try {
      for (const [index, part] of partsOf(html).entries()) await writeTextFile(`${parts}/${String(index).padStart(5, "0")}.html`, part, null);
      return await shell(PUT_PAGE, parts, base, mark);
    } finally {
      await shell(DROP_PARTS, parts).catch((error) => console.log(`chartroom: ${parts} is left behind: ${error.message}`));
    }
  }

  openSaveMenu(isOpen, cx) {
    this.isSaveMenuOpen = isOpen;
    if (isOpen) {
      this.saveMenuCursor = NO_ROW;
      this.saveMenuList.focus();
    } else this.handle.focus();
    cx.notify();
  }

  pickSaveWay(id, cx) {
    this.openSaveMenu(false, cx);
    if (id === "picture") this.savePicture(cx);
    else this.askPage(cx);
  }

  saveMenuKey(e, cx) {
    const k = e.key;
    if (k === "down" || k === "up") this.saveMenuCursor = cursorAfter(k, this.saveMenuCursor, SAVE_WAYS.length);
    else if (k === "enter") {
      if (this.saveMenuCursor !== NO_ROW) this.pickSaveWay(SAVE_WAYS[this.saveMenuCursor].id, cx);
    } else if (k === "escape") this.openSaveMenu(false, cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }
}
