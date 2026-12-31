import { exec, focused, notify, pickFolder, run, spaces } from "herdr";
import { pickerItems, projectsOf } from "./model.js";
import { chartedFrom, FIND_CHARTS } from "./find.js";
import { isIn, keyOf } from "./home-model.js";
import { tellOpened } from "./home.js";
import { pickerRows } from "./projects.js";
import { BLOCK, MOD, PINNED, PICKED, baseName, store } from "./shared.js";

const MAX_PICKED = 8;

export class Picking {
  projects() {
    return projectsOf(spaces(), this.picked);
  }

  togglePicker(cx) {
    this.isPicking = !this.isPicking;
    this.isSearching = false;
    if (this.isPicking) {
      const rows = pickerRows(this.projects());
      const current = rows.findIndex((row) => (row.kind === "follow" ? !this.pinned : row.kind === "project" && row.project.folder === this.pinned?.folder && row.project.on === (this.pinned.on ?? null)));
      this.cursor = Math.max(0, current);
      this.showPicked();
      this.checkCharts(cx);
    }
    cx.notify();
  }

  showPicked() {
    const item = pickerItems(this.projects()).findIndex((one) => one.row === this.cursor);
    if (item >= 0) this.projectScroll.scroll_to_item(item);
  }

  checkCharts(cx) {
    const byMachine = new Map();
    for (const project of this.projects()) {
      if (!byMachine.has(project.on)) byMachine.set(project.on, []);
      byMachine.get(project.on).push(project);
    }
    for (const [on, projects] of byMachine) {
      cx.spawn(async (cx) => {
        try {
          const result = await exec("sh", ["-c", FIND_CHARTS, "find", ...projects.map((project) => project.folder)], { on });
          if (result.code !== 0) throw new Error(result.stderr.trim() || `looking for charts ended with ${result.code}`);
          const found = chartedFrom(result.stdout);
          for (const project of projects) this.charted.set(project.key, { map: found.get(project.folder) ?? null, error: null });
        } catch (error) {
          for (const project of projects) this.charted.set(project.key, { map: null, error: `${on ?? "This computer"} did not answer: ${error.message ?? error}` });
        }
        cx.notify();
      });
    }
  }

  onRow(row, cx) {
    if (row.kind === "follow") this.pin(null, cx);
    else if (row.kind === "project") this.pin({ folder: row.project.folder, on: row.project.on, label: row.project.label }, cx);
    else this.chooseFolder(cx);
  }

  pin(project, cx) {
    if (this.aim) this.drawFor = null;
    Object.assign(this, { pinned: project, aim: null });
    store(PINNED, project);
    this.isPicking = false;
    this.keepSeen();
    const context = JSON.stringify(this.where());
    const seen = project && this.lastSeen(project, this.views.get(context));
    if (seen) this.views.set(context, seen);
    this.refresh(cx);
    cx.notify();
  }

  chooseFolder(cx) {
    cx.spawn(async (cx) => {
      try {
        const folder = await pickFolder({ prompt: "Chart" });
        if (!folder) return;
        this.picked = [folder, ...this.picked.filter((one) => one !== folder)].slice(0, MAX_PICKED);
        store(PICKED, this.picked);
        const project = { folder, on: null, label: baseName(folder) };
        if (this.isHome) this.openProject({ ...project, id: keyOf(project) }, cx);
        else this.pin(project, cx);
      } catch (error) {
        notify({ title: "Chartroom", body: `The folder picker did not open: ${error.message ?? error}`, level: "error" });
      }
    });
  }

  // First the space on its own folder, then those inside it that do not lead to another chart.
  spacesOf({ cwd, on, space }) {
    if (space) return spaces().filter((one) => one.id === space);
    const folder = this.folder ?? cwd;
    const onMachine = spaces().filter((one) => one.folder && (one.machine ?? null) === (on ?? null));
    const at = (wanted) => onMachine.filter((one) => keyOf({ folder: one.folder, on }) === keyOf({ folder: wanted, on }));
    const rootOf = (one) => this.homeFound.get(keyOf({ folder: one.folder, on }))?.root ?? folder;
    const inside = onMachine.filter((one) => isIn(one.folder, folder) && keyOf({ folder: rootOf(one), on }) === keyOf({ folder, on }));
    return [...at(cwd), ...at(folder), ...inside];
  }

  openFullSize() {
    // The chart left in view, also when the place it was left for is on the same machine.
    const place = this.isLeaving && this.folder ? { cwd: this.folder, on: this.chartOn ?? null, space: null } : this.place;
    if (!place?.cwd) return;
    const active = spaces().find((one) => one.active);
    const own = this.spacesOf(place);
    const at = (own[0] ?? active)?.id ?? null;
    const space = [active, ...own].find((one) => one && this.fullSizeTab(one));
    const ours = space ? this.fullSizeTab(space) : null;
    const folder = this.folder ?? place.cwd;
    if (ours) {
      tellOpened(space, { folder, on: place.on ?? null, label: this.chart?.name ?? baseName(folder) }, { focus: this.focus, selected: this.selected });
      if (!space.active) run("space.select", { id: space.id });
      return run("tab.select", { id: ours });
    }
    const project = (place === this.place && this.pinned) || { folder, on: place.on, label: this.chart?.name ?? baseName(folder) };
    run("tab.new", { space: at, name: "Chartroom", mod: MOD, props: { tab: true, space: at, isDirect: true, project, focus: this.focus, selected: this.selected } });
  }

  hide() {
    const pane = focused()?.pane;
    run("layout.hide", { id: BLOCK });
    if (pane) run("pane.focus", { pane });
  }
}
