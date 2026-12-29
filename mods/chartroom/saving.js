import { appHome, exec, home, notify, pickFolder, readTextFile, setShared, shared, theme, writeTextFile } from "herdr";
import { explainKey, FREE_PICTURE, MAKE_PNG, SHOW_FILE } from "./find.js";
import { keyOf } from "./home-model.js";
import { trailOf } from "./level-model.js";
import { iconsOf, pictureInSlices } from "./picture.js";
import { ICONS, MOD, baseName, pauseOn } from "./shared.js";

export const SHOW_PICTURE = "picture";
const SAVED = "chartroom.picture";
const LONGEST_NAME = 80;
const SHARPNESS = 3;
const MOST_PIXELS = 40e6;
const NO_CONVERTER = 3;

const slug = (words) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");

export const pictureName = (words) => Array.from(words.map(slug).filter(Boolean).join("-") || "chart").slice(0, LONGEST_NAME).join("").replace(/-+$/, "");

export const markFor = (words) => `chartroom-${explainKey(words.join("\n"))}`;

export const projectKeyOf = ({ folder, chartOn }) => keyOf({ folder: folder ?? "", on: chartOn ?? null });

const shortFolder = (folder) => (folder === home() ? "~" : folder.startsWith(`${home()}/`) ? `~${folder.slice(home().length)}` : folder);

export function tellSaved(title, path, folder, more = "") {
  setShared(SAVED, path);
  notify({ title, body: `${baseName(path).replace(/\.(png|svg)$/, "")} in ${shortFolder(folder)}${more}`, level: "success", action: { name: `${MOD}.${SHOW_PICTURE}` } });
}

export function longestSide(svg) {
  const [width, height] = /^<svg [^>]*?width="(\d+)" height="(\d+)"/.exec(svg).slice(1).map(Number);
  return Math.round(Math.max(width, height) * Math.min(SHARPNESS, Math.sqrt(MOST_PIXELS / (width * height))));
}

export const iconsFor = async (cards) => new Map(await Promise.all(iconsOf(cards).map(async (name) => [name, await readTextFile(`${appHome()}/${ICONS}/${name}.svg`)])));

export class Saving {
  canSavePicture(view) {
    return Boolean(view?.laid?.lines && view.laid.cards.length) && !this.dive && !this.isSavingPicture;
  }

  whatIsLit(level) {
    const labelOf = (id) => [...level.inside, ...level.outside].find((card) => card.id === id)?.label ?? null;
    const live = this.liveImpact();
    if (live?.result) {
      const label = labelOf(live.source) ?? this.chart.nodes.get(live.source.slice(2))?.label ?? baseName(live.source);
      const [about, way] = live.result.direction === "uses" ? [`What ${label} relies on`, "uses"] : [`Impact of ${label}`, "impact"];
      return this.impactDirectOnly ? { about: `${about}, direct only`, words: [way, label, "direct only"], card: live.source } : { about, words: [way, label], card: live.source };
    }
    const answer = this.asksHere().find((ask) => ask.id === this.shownAnswer);
    if (answer) return { about: answer.question, words: ["answer", answer.question], card: answer.card, answer: answer.id };
    return { about: "", words: this.selected ? [labelOf(this.selected) ?? ""] : [], card: this.selected };
  }

  shot(view) {
    const { level, elk } = view;
    const part = level.focus === null ? null : this.chart.nodes.get(level.focus);
    const lit = this.whatIsLit(level);
    const changes = this.changesOn(level);
    const words = changes?.size ? [...lit.words, "what is new"] : lit.words;
    const about = lit.about || !changes?.size ? { about: lit.about } : { about: "New since the last drawing", tone: "done" };
    const place = part ? ["inside", part.label] : ["whole app"];
    return {
      t: { ...theme() }, level, elk, direction: this.direction(), name: part?.label ?? this.chart.name, part, summary: part?.summary ?? this.chart.summary ?? "", ...about,
      selected: this.selected, lighted: this.lighted(), changes, impact: this.impactHere(level),
      file: pictureName([this.chart.name, ...place, ...words]),
      mark: markFor([projectKeyOf(this), this.chart.name, ...trailOf(this.chart, level.focus).map((one) => one.label), ...words, lit.card ?? "", ...(lit.answer ? [lit.answer] : [])]),
    };
  }

  savePicture(cx) {
    const view = this.view();
    if (!this.canSavePicture(view)) return;
    const shot = this.shot(view);
    this.isSavingPicture = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const folder = await pickFolder({ prompt: "Save here" });
        if (folder) await this.writePicture(shot, folder, cx);
      } catch (error) {
        notify({ title: "Chartroom", body: `The picture could not be saved: ${error.message ?? error}`, level: "error" });
      } finally {
        this.isSavingPicture = false;
        cx.notify();
      }
    });
  }

  async writePicture(shot, folder, cx) {
    const icons = await iconsFor([...shot.level.inside, ...shot.level.outside]);
    const svg = await pictureInSlices({ ...shot, icons }, pauseOn(cx));
    const free = await exec("sh", ["-c", FREE_PICTURE, "free", `${folder}/${shot.file}`, shot.mark]);
    if (free.code !== 0) throw new Error(free.stderr.trim() || `${shot.file} is taken in ${folder}`);
    const path = free.stdout;
    await writeTextFile(`${path}.svg`, svg, await readTextFile(`${path}.svg`));
    const made = await exec("sh", ["-c", MAKE_PNG, "png", path, String(longestSide(svg)), shot.mark]);
    if (made.code !== 0 && made.code !== NO_CONVERTER) console.log(`chartroom: no PNG of ${path}.svg: ${made.stderr.trim()}`);
    tellSaved(made.code === 0 ? "Saved as SVG and PNG" : "Saved as SVG", `${path}.${made.code === 0 ? "png" : "svg"}`, folder);
  }
}

export async function showPicture() {
  const path = shared(SAVED);
  if (!path) return;
  try {
    const shown = await exec("sh", ["-c", SHOW_FILE, "show", path]);
    if (shown.code !== 0) throw new Error(shown.stderr.trim() || "it is moved or deleted");
  } catch (error) {
    notify({ title: "Chartroom", body: `${baseName(path)} could not be shown: ${error.message ?? error}`, level: "warning" });
  }
}
