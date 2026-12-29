import { exec, focused, run, spaces } from "herdr";
import { editorArgv, editorFrom, opensWindow, placeFor } from "./editor.js";
import { FIND_EDITOR } from "./find.js";
import { baseName, placeInView } from "./shared.js";

export class Editing {
  editorPlace() {
    return this.folder ? placeFor({ on: placeInView(this)?.on ?? null, folder: this.folder, spaces: spaces(), isBlockFocused: focused()?.pane === null }) : null;
  }

  openFile(card, line, cx) {
    const place = card?.kind === "file" ? this.editorPlace() : null;
    if (!place || this.isOpeningFile) return;
    const file = { path: `${this.folder}/${card.path}`, line, folder: this.folder, on: placeInView(this)?.on ?? null };
    this.isOpeningFile = true;
    cx.spawn(async (cx) => {
      try {
        const found = await exec("sh", ["-c", FIND_EDITOR, "editor", file.path], { on: file.on });
        if (found.code === 3) this.noteFor(`${card.path} is gone since this chart was drawn`, cx);
        else await this.startEditor(editorFrom(found.stdout), file, place);
      } catch (error) {
        this.noteFor(`${card.path} could not be opened: ${error.message ?? error}`, cx);
      } finally {
        this.isOpeningFile = false;
      }
    });
  }

  async startEditor(asked, { path, line, folder, on }, { space, place }) {
    const isWindowed = opensWindow(asked);
    const argv = editorArgv({ editor: on && isWindowed ? "vi" : asked, path, line });
    const name = baseName(path);
    if (isWindowed && !on) {
      const [command, ...args] = argv;
      const started = await exec(command, args, { cwd: folder });
      if (started.code !== 0) throw new Error(started.stderr.trim() || `${asked} ended with ${started.code}`);
    } else if (space) run("tab.new", { space, name, folder, argv });
    else run("terminal.open", { place, name, folder, argv });
  }
}
