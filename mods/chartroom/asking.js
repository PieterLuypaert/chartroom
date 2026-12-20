import { exec } from "herdr";
import { cardIdOn, isExplanationCurrent } from "./level-model.js";
import { MODELS } from "./models.js";
import { asksFor, asksFrom, explainKey, FIND_ASKS, FIND_EXPLAIN, START_ASK, STOP_ASK } from "./find.js";
import { ASK_MODEL, store } from "./shared.js";

const ASK_POLL_MS = 1500;

export class Asking {
  loadAsks(cx) {
    const folder = this.folder;
    this.asksFolder = folder;
    if (!folder || this.place?.on) {
      this.asks = [];
      return;
    }
    cx.spawn(async (cx) => {
      try {
        const result = await exec("sh", ["-c", FIND_ASKS, "asks", folder]);
        if (this.folder !== folder) return;
        this.asks = asksFrom(result.stdout);
        const answered = this.asks.find((one) => one.id === this.waitingFor && one.status !== "asking");
        if (answered) {
          this.waitingFor = null;
          if (answered.status === "done") this.shownAnswer = answered.id;
        }
        if (this.asks.some((one) => one.status === "asking")) cx.timer.after(ASK_POLL_MS, (cx) => this.loadAsks(cx));
      } catch (error) {
        console.log(`chartroom: the answers in ${folder} could not be read: ${error.message ?? error}`);
      }
      cx.notify();
    });
  }

  ask(cx) {
    const question = this.question.value().trim();
    const folder = this.folder;
    if (!question || !this.chart || !folder || this.place?.on) return;
    const { selected: card, focus } = this;
    const id = String(Date.now());
    const model = this.askModel;
    this.question.set_value("");
    this.asks = [{ id, question, card, focus, model, status: "asking" }, ...this.asks];
    this.waitingFor = id;
    cx.spawn(async (cx) => {
      try {
        const started = await exec("sh", ["-c", START_ASK, "ask", folder, await this.script("ask.js"), id, JSON.stringify({ question, card, focus, model })]);
        if (started.code !== 0) throw new Error(started.stderr.trim() || `starting it ended with ${started.code}`);
        cx.timer.after(ASK_POLL_MS, (cx) => this.loadAsks(cx));
      } catch (error) {
        this.asks = this.asks.map((one) => (one.id === id ? { ...one, status: "failed", error: error.message ?? String(error) } : one));
      }
      cx.notify();
    });
    cx.notify();
  }

  stopAsk(one, cx) {
    if (!one.pid) return;
    cx.spawn(async (cx) => {
      const stopped = await exec("sh", ["-c", STOP_ASK, "stop", String(one.pid)]);
      if (stopped.code !== 0) console.log(`chartroom: ${stopped.stderr.trim()}`);
      this.loadAsks(cx);
    });
  }

  showAnswer(one, cx) {
    this.shownAnswer = this.shownAnswer === one.id ? null : one.id;
    cx.notify();
  }

  asksHere() {
    return asksFor(this.asks, { focus: this.focus, card: this.selected });
  }

  lighted() {
    const one = this.asksHere().find((ask) => ask.id === this.shownAnswer);
    const explained = this.explanation?.status === "done" && this.explanation.card === this.selected ? this.explanation.cards ?? [] : [];
    const refs = [...(one?.cards ?? []), ...explained];
    if (!refs.length || !this.chart) return new Set();
    return new Set(refs.map((ref) => cardIdOn(this.chart, this.focus, ref)).filter((id) => id && id !== this.selected));
  }

  explainSoon(cx, isAsked = false) {
    this.explanation = null;
    const card = this.selected;
    if (!card || !this.chart || !this.folder || this.place?.on) return;
    this.explain(card, ++this.explainCount, cx, isAsked);
  }

  explain(card, count, cx, isAsked) {
    const folder = this.folder;
    const key = explainKey(card);
    const chart = this.chart;
    const again = (cx) => cx.timer.after(ASK_POLL_MS, (cx) => count === this.explainCount && this.explain(card, count, cx, false));
    cx.spawn(async (cx) => {
      try {
        const found = await exec("sh", ["-c", FIND_EXPLAIN, "explain", folder, key]);
        if (count !== this.explainCount) return;
        const record = asksFrom(found.stdout)[0] ?? null;
        const isKept = record?.card === card && (record.status === "asking" || (record.status === "done" && isExplanationCurrent(chart, record)));
        if (isKept || (!record && this.explaining?.key === key)) {
          this.explanation = record ?? { card, status: "asking" };
          if (this.explanation.status === "asking") again(cx);
          return;
        }
        if (!isAsked) {
          this.explanation = { card, status: "none" };
          return;
        }
        this.explanation = { card, status: "asking" };
        const started = await exec("sh", ["-c", START_ASK, "explain", folder, await this.script("ask.js"), key, JSON.stringify({ explain: true, card, focus: this.focus })]);
        if (started.code !== 0) throw new Error(started.stderr.trim() || `starting it ended with ${started.code}`);
        this.explaining = { key };
        again(cx);
      } catch (error) {
        if (count === this.explainCount) this.explanation = { card, status: "failed", error: error.message ?? String(error) };
      } finally {
        cx.notify();
      }
    });
  }

  labelOf(card, focus) {
    if (card) return this.cardLabel(card) ?? "this card";
    return focus ? this.chart?.nodes.get(focus)?.label ?? "this part" : this.chart?.name ?? "this app";
  }

  cardLabel(ref) {
    if (ref?.startsWith("n:")) return this.chart?.nodes.get(ref.slice(2))?.label ?? null;
    if (ref?.startsWith("f:")) return this.chart?.files.get(ref.slice(2))?.name ?? ref.slice(2);
    return null;
  }

  askView() {
    const canAsk = Boolean(this.folder) && !this.place?.on;
    return {
      field: this.question,
      isTyping: this.isTyping,
      canAsk,
      reason: this.place?.on ? "Asking about a chart needs the project on this computer." : "",
      subject: this.labelOf(this.selected, this.focus),
      asks: this.asksHere().slice(0, 8),
      shownId: this.shownAnswer,
      onAsk: (cx) => this.ask(cx),
      onShow: (one, cx) => this.showAnswer(one, cx),
      onStop: (one, cx) => this.stopAsk(one, cx),
      model: this.askModel,
      isModelOpen: this.isModelOpen,
      modelCursor: this.modelCursor,
      modelList: this.modelList,
      onModelOpen: (isOpen, cx) => this.openModels(isOpen, cx),
      onModel: (id, cx) => this.pickModel(id, cx),
      onModelKey: (e, cx) => this.modelKey(e, cx),
    };
  }

  openModels(isOpen, cx) {
    this.isModelOpen = isOpen;
    if (isOpen) {
      this.modelCursor = Math.max(0, MODELS.findIndex((one) => one.id === this.askModel));
      this.modelList.focus();
    } else this.handle.focus();
    cx.notify();
  }

  pickModel(id, cx) {
    this.askModel = id;
    store(ASK_MODEL, id);
    this.isModelOpen = false;
    this.question.focus();
    cx.notify();
  }

  modelKey(e, cx) {
    const k = e.key;
    if (k === "down" || k === "up") this.modelCursor = (this.modelCursor + (k === "down" ? 1 : MODELS.length - 1)) % MODELS.length;
    else if (k === "enter") this.pickModel(MODELS[this.modelCursor].id, cx);
    else if (k === "escape") this.openModels(false, cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }
}
