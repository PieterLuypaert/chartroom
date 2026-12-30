import { exec, notify } from "herdr";
import { cardIdOn, isExplanationCurrent } from "./level-model.js";
import { MODELS } from "./models.js";
import { asksFor, asksFrom, CALL_OFF, END_ASK, explainKey, FIND_ASKS, FIND_EXPLAIN, START_ASK, STOP_ASK, stopMark, WHY_NOT_ASKED } from "./find.js";
import { ASK_MODEL, isFar, isOpen, store } from "./shared.js";
import { suggestionsFor } from "./asking-view.js";
import { conversationsOf } from "./conversations.js";
import { stopWaiting, waitFor } from "./lookout.js";
import { NOT_BEGUN, settled, START_MS } from "./ready.js";

const ASK_POLL_MS = 1500;
const ARRIVE_MS = 40;
const QUESTION_ROWS = 5;
const NEWEST_ANSWER = 2;

const isKept = (chart, card, record) => record?.card === card && (record.status === "asking" || (record.status === "done" && isExplanationCurrent(chart, record)));

function explanationFrom(chart, card, record) {
  if (isKept(chart, card, record)) return record;
  return record?.card === card && record.status === "failed" ? { card, status: "failed", error: record.error } : { card, status: "none" };
}

const asksIn = async (folder) => asksFrom((await exec("sh", ["-c", FIND_ASKS, "asks", folder])).stdout).map((one) => settled(one));

const explanationIn = async (folder, card) => settled(asksFrom((await exec("sh", ["-c", FIND_EXPLAIN, "explain", folder, explainKey(card)])).stdout)[0] ?? null);

const whyNotBegun = async (folder, id) => (await exec("sh", ["-c", WHY_NOT_ASKED, "why", folder, id])).stdout.trim() || NOT_BEGUN;

const neverBegan = (one) => one.isUnasked && one.status === "asking" && Date.now() - (one.sentAt ?? Infinity) >= START_MS;

// How often something was asked or stopped on a chart, for the other panels and tabs that show it.
const told = new Map();
const isRecent = ({ at }) => Date.now() - at < START_MS;

function tell(folder, id = null) {
  const { count = 0, asked = [] } = told.get(folder) ?? {};
  told.set(folder, { count: count + 1, asked: [...asked.filter(isRecent), ...(id ? [{ id, at: Date.now() }] : [])] });
}

// A question is told of when its process starts, and that can take a while to write it down.
const isExpecting = (folder, asks) => Boolean(told.get(folder)?.asked.some((one) => isRecent(one) && !asks.some(({ id }) => id === one.id)));

const makingKey = (folder, card) => `${folder}:${card}`;

const failed = (body) => notify({ title: "Chartroom", body, level: "error" });

function withUnasked(asks, unasked) {
  const all = [...asks];
  for (const one of unasked.filter(({ id }) => !asks.some((other) => other.id === id))) {
    const older = all.findIndex(({ id }) => Number(id) < Number(one.id));
    all.splice(older < 0 ? all.length : older, 0, one);
  }
  return all;
}

export class Asking {
  loadOwnAsks(cx) {
    const { folder, chartOn, asksFolder, asksOn, asks, replying } = this;
    if (folder === asksFolder && chartOn === asksOn) return;
    if (asksFolder && !asksOn) this.asksElsewhere().set(asksFolder, { asks, replying });
    Object.assign(this, this.asksElsewhere().get(folder) ?? { asks: [], replying: null });
    this.loadAsks(cx);
  }

  loadAsks(cx) {
    const { folder, chartOn } = this;
    Object.assign(this, { asksFolder: folder, asksOn: chartOn });
    if (!folder || chartOn) {
      this.asks = [];
      return;
    }
    this.toldHere = told.get(folder)?.count;
    const turn = (this.askTurn = (this.askTurn ?? 0) + 1);
    cx.spawn(async (cx) => {
      try {
        const asks = await asksIn(folder);
        const lost = this.asks.filter((one) => neverBegan(one) && !asks.some(({ id }) => id === one.id));
        const reasons = await Promise.all(lost.map((one) => whyNotBegun(folder, one.id)));
        lost.forEach((one, at) => this.changeAsk(folder, one.id, { status: "failed", error: reasons[at] }));
        if (this.folder !== folder || this.chartOn !== chartOn) return;
        if (isExpecting(folder, asks)) this.toldHere = null;
        const waited = new Set(this.asks.filter((one) => one.status === "asking").map((one) => one.id));
        this.asks = withUnasked(asks, this.asks.filter((one) => one.isUnasked));
        for (const one of asks) if (waited.has(one.id) && one.status === "done") this.arrived(one.id, one.card, cx);
        const answered = this.asks.find((one) => one.id === this.waitingFor && one.status !== "asking");
        if (answered) {
          this.waitingFor = null;
          if (answered.status === "done") this.shownAnswer = answered.id;
        }
        if (this.asks.some((one) => one.status === "asking")) cx.timer.after(ASK_POLL_MS, (cx) => turn === this.askTurn && this.loadAsks(cx));
      } catch (error) {
        console.log(`chartroom: the answers in ${folder} could not be read: ${error.message ?? error}`);
      }
      cx.notify();
    });
  }

  hearAsks(cx) {
    const { folder } = this;
    if (isOpen() && folder && folder === this.asksFolder && !this.asksOn && this.toldHere !== told.get(folder)?.count) this.loadAsks(cx);
  }

  submitted(e, cx) {
    if (!e.shift) this.ask(cx);
  }

  ask(cx) {
    const question = this.question.value().trim();
    const { folder } = this;
    if (!question || !this.chart || !folder || isFar(this)) return;
    const { selected: card, focus } = this;
    const id = String(Date.now());
    const reply = this.replyHere();
    const asked = { question, card, focus, model: this.modelNow(), ...(reply && { follows: reply.id }) };
    const label = this.chart.name;
    this.question.set_value("");
    this.replying = null;
    this.asks = [{ id, ...asked, status: "asking", isUnasked: true }, ...this.asks];
    this.waitingFor = id;
    this.detailsScroll.scroll_to_item(NEWEST_ANSWER + conversationsOf(this.asksHere())[0].asks.length - 1);
    cx.spawn(async (cx) => {
      try {
        const script = await this.script("ask.js");
        if (this.isCalledOff(id)) return;
        const since = Date.now();
        const started = await exec("sh", ["-c", START_ASK, "ask", folder, script, id, JSON.stringify(asked)]);
        if (this.isCalledOff(id)) return;
        if (started.code !== 0) throw new Error(started.stderr.trim() || `starting it ended with ${started.code}`);
        this.changeAsk(folder, id, { sentAt: since });
        tell(folder, id);
        waitFor({ kind: "ask", folder, label, id, question, card, focus, since });
        cx.timer.after(ASK_POLL_MS, (cx) => this.loadAsks(cx));
      } catch (error) {
        const words = error.message ?? String(error);
        const isInView = !this.isLeaving && this.asks.some((one) => one.id === id);
        if (!isInView) failed(`Your question about ${label} could not be asked: ${words}`);
        this.changeAsk(folder, id, { status: "failed", error: words });
      }
      cx.notify();
    });
    cx.notify();
  }

  asksElsewhere() {
    this.asksLeft ??= new Map();
    return this.asksLeft;
  }

  changeAsk(folder, id, change) {
    const changed = (asks) => asks.map((one) => (one.id === id ? { ...one, ...change } : one));
    this.asks = changed(this.asks);
    const left = this.asksElsewhere().get(folder);
    if (left) left.asks = changed(left.asks);
  }

  stopAsk(one, cx) {
    const folder = this.folder;
    cx.spawn(async (cx) => {
      if (!one.pid) await this.callOff({ kind: "ask", folder, id: one.id }, one.id);
      const kept = one.pid ? one : (await asksIn(folder)).find((other) => other.id === one.id);
      const isStopped = await this.stopReading(kept?.pid, folder, `asks/${one.id}`);
      if (!isStopped && !kept) this.changeAsk(folder, one.id, { status: "stopped" });
      tell(folder);
      this.loadAsks(cx);
    });
  }

  stopExplaining(cx) {
    const { folder, explanation: one } = this;
    if (one?.status !== "asking") return;
    const since = this.madeSince(folder, one.card);
    if (!one.pid && since) return this.callOffExplaining(folder, one.card, since, cx);
    cx.spawn(async (cx) => {
      const isStopped = await this.stopReading(one.pid ?? (await explanationIn(folder, one.card))?.pid, folder, `explains/${explainKey(one.card)}`);
      if (!isStopped) return;
      this.readingEnded(folder, one.card);
      if (this.folder !== folder) return;
      if (this.explanation?.card === one.card) this.explanation = { card: one.card, status: "none" };
      cx.notify();
    });
  }

  callOffExplaining(folder, card, since, cx) {
    this.readingEnded(folder, card);
    this.explanation = { card, status: "none" };
    cx.notify();
    const key = explainKey(card);
    cx.spawn(async (cx) => {
      await this.callOff({ kind: "explain", folder, card }, stopMark(key, since));
      const record = await explanationIn(folder, card);
      if (!(Date.parse(record?.startedAt) >= since) || this.madeSince(folder, card)) return;
      if (record.status === "asking") await this.stopReading(record.pid, folder, `explains/${key}`);
      else if (this.folder === folder && this.selected === card) this.explainSoon(cx);
    });
  }

  isCalledOff(mark) {
    return Boolean(this.calledOff?.has(mark));
  }

  async callOff(waited, mark) {
    this.calledOff = (this.calledOff ?? new Set()).add(mark);
    stopWaiting(waited);
    try {
      const marked = await exec("sh", ["-c", CALL_OFF, "off", waited.folder, mark]);
      if (marked.code !== 0) throw new Error(marked.stderr.trim() || `it ended with ${marked.code}`);
    } catch (error) {
      console.log(`chartroom: a question in ${waited.folder} could not be called off: ${error.message ?? error}`);
    }
  }

  async stopReading(pid, folder, record) {
    if (pid) {
      const stopped = await exec("sh", ["-c", STOP_ASK, "stop", String(pid)]);
      if (stopped.code === 0) return true;
      console.log(`chartroom: ${stopped.stderr.trim()}`);
    }
    return (await exec("sh", ["-c", END_ASK, "end", folder, record])).code === 0;
  }

  askedHere() {
    if (this.asked?.folder !== this.folder) this.asked = { folder: this.folder, reading: new Map(), news: new Set() };
    return this.asked;
  }

  arrived(key, card, cx) {
    if (card && card !== this.selected) this.askedHere().news.add(card);
    const arriving = { key };
    this.arriving = arriving;
    cx.timer.after(ARRIVE_MS, (cx) => {
      if (this.arriving !== arriving) return;
      this.arriving = null;
      cx.notify();
    });
  }

  showAnswer(one, cx) {
    this.shownAnswer = this.shownAnswer === one.id ? null : one.id;
    cx.notify();
  }

  reply(one, cx) {
    const isOff = this.replyHere()?.id === one.id;
    const isListed = MODELS.some(({ id }) => id === one.model);
    this.replying = isOff ? null : { id: one.id, question: one.question, model: isListed ? one.model : this.askModel, folder: this.folder, card: this.selected, focus: this.focus };
    this.question.focus();
    cx.notify();
  }

  replyHere() {
    const one = this.replying;
    const isHere = one && one.folder === this.folder && one.card === this.selected && one.focus === this.focus && this.asks.some(({ id }) => id === one.id);
    if (!isHere) this.replying = null;
    return this.replying;
  }

  modelNow() {
    return this.replyHere() ? this.replying.model : this.askModel;
  }

  asksHere() {
    return asksFor(this.asks, { focus: this.focus, card: this.selected });
  }

  onLevel(refs) {
    if (!refs.length || !this.chart) return new Set();
    return new Set(refs.map((ref) => cardIdOn(this.chart, this.focus, ref)).filter(Boolean));
  }

  lighted() {
    const one = this.asksHere().find((ask) => ask.id === this.shownAnswer);
    const explained = this.explanation?.status === "done" && this.explanation.card === this.selected ? this.explanation.cards ?? [] : [];
    return this.litBy([...(one?.cards ?? []), ...explained]);
  }

  // The picked card stands out already.
  litBy(refs) {
    const cards = this.onLevel(refs ?? []);
    cards.delete(this.selected);
    return cards;
  }

  cardsRead() {
    if (isFar(this)) return new Set();
    const asked = this.asks.filter((one) => one.status === "asking" && one.card).map((one) => one.card);
    const explained = this.explanation?.status === "asking" ? [this.explanation.card] : [];
    return this.onLevel([...asked, ...explained, ...this.askedHere().reading.keys()]);
  }

  cardsWithNews() {
    return isFar(this) ? new Set() : this.onLevel([...this.askedHere().news]);
  }

  explanationsMade() {
    this.making ??= new Map();
    return this.making;
  }

  madeSince(folder, card) {
    return this.explanationsMade().get(makingKey(folder, card)) ?? null;
  }

  readingEnded(folder, card) {
    if (this.asked?.folder === folder) this.asked.reading.delete(card);
    this.explanationsMade().delete(makingKey(folder, card));
  }

  // One that never began left no record that says why.
  whyUnmade() {
    this.unmade ??= new Map();
    return this.unmade;
  }

  notMade(folder, card, error, since) {
    this.whyUnmade().set(makingKey(folder, card), { error, since });
    return { card, status: "failed", error };
  }

  explanationNow(folder, chart, card, record) {
    const why = this.whyUnmade().get(makingKey(folder, card));
    return !why || Date.parse(record?.startedAt) >= why.since ? explanationFrom(chart, card, record) : { card, status: "failed", error: why.error };
  }

  explainSoon(cx, isAsked = false) {
    const card = this.selected;
    if (isAsked && this.madeSince(this.folder, card) !== null) return;
    this.explanation = null;
    if (!card || !this.chart || !this.folder || isFar(this)) return;
    this.askedHere().news.delete(card);
    this.explain(card, ++this.explainCount, cx, isAsked);
  }

  explain(card, count, cx, isAsked) {
    const { folder, chart, chartOn, focus } = this;
    const name = this.labelOf(card, focus);
    const { reading } = this.askedHere();
    const wasRead = reading.has(card);
    const isMade = () => !isAsked && this.madeSince(folder, card) !== null;
    const isHere = () => this.folder === folder && this.chartOn === chartOn;
    const isShown = () => isHere() && this.selected === card && (isAsked || count === this.explainCount);
    const made = Date.now();
    const isOff = () => isAsked && this.isCalledOff(stopMark(explainKey(card), made));
    if (isAsked) {
      reading.delete(card);
      this.whyUnmade().delete(makingKey(folder, card));
      this.explanationsMade().set(makingKey(folder, card), made);
    }
    cx.spawn(async (cx) => {
      try {
        const record = await explanationIn(folder, card).catch((error) => {
          if (!isMade()) throw error;
          return null;
        });
        const isUsable = isKept((isHere() && this.chart) || chart, card, record);
        const isUnreadable = wasRead && !record;
        if (isUsable || (isAsked && isUnreadable)) this.explanationsMade().delete(makingKey(folder, card));
        if (isUsable || isMade() || isUnreadable) {
          const found = isUsable ? record : { card, status: "asking" };
          if (isShown()) this.explanation = found;
          if (found.status === "asking" && this.folder === folder) this.followExplaining(card, cx, this.madeSince(folder, card));
          return;
        }
        if (!isAsked) {
          if (isShown()) this.explanation = this.explanationNow(folder, chart, card, record);
          return;
        }
        if (isShown()) this.explanation = { card, status: "asking" };
        cx.notify();
        const script = await this.script("ask.js");
        if (isOff()) return;
        const since = Date.now();
        const started = await exec("sh", ["-c", START_ASK, "explain", folder, script, explainKey(card), JSON.stringify({ explain: true, card, focus, since: made })]);
        if (isOff()) return;
        if (started.code !== 0) throw new Error(started.stderr.trim() || `starting it ended with ${started.code}`);
        waitFor({ kind: "explain", folder, label: chart.name, card, focus, name, since });
        if (this.folder === folder) this.followExplaining(card, cx, since);
      } catch (error) {
        if (isOff()) return;
        const words = error.message ?? String(error);
        if (isAsked) this.readingEnded(folder, card);
        const found = isAsked ? this.notMade(folder, card, words, made) : { card, status: "failed", error: words };
        if (isShown()) {
          this.explanation = found;
          this.explainCount += 1;
        }
        if (isAsked && (this.isLeaving || !isShown())) failed(`The explanation of ${name} could not be made: ${words}`);
      } finally {
        cx.notify();
      }
    });
  }

  followExplaining(card, cx, since = null) {
    const asked = this.askedHere();
    if (asked.reading.has(card)) return;
    asked.reading.set(card, since);
    this.readExplaining(card, asked, cx);
  }

  readExplaining(card, asked, cx) {
    const isFollowed = () => asked === this.askedHere() && asked.reading.has(card);
    cx.timer.after(ASK_POLL_MS, (cx) => cx.spawn(async (cx) => {
      if (!isFollowed()) return;
      const isHere = () => this.selected === card && this.explanation?.card === card;
      try {
        const record = await explanationIn(asked.folder, card);
        if (!isFollowed()) return;
        const since = asked.reading.get(card);
        const isUnbegun = since && (!record || Date.parse(record.startedAt) < since);
        const isStarting = isUnbegun && Date.now() - since < START_MS;
        if (isStarting || record?.status === "asking") {
          if (!isStarting && isHere()) this.explanation = record;
          this.readExplaining(card, asked, cx);
          return;
        }
        const why = isUnbegun ? await whyNotBegun(asked.folder, explainKey(card)) : null;
        if (!isFollowed()) return;
        this.readingEnded(asked.folder, card);
        const failedNow = why ? this.notMade(asked.folder, card, why, since) : null;
        if (isHere()) this.explanation = failedNow ?? explanationFrom(this.chart, card, record);
        if (!isUnbegun && record?.status === "done") this.arrived(card, card, cx);
      } catch (error) {
        if (!isFollowed()) return;
        this.readingEnded(asked.folder, card);
        if (isHere()) this.explanation = { card, status: "failed", error: error.message ?? String(error) };
      }
      cx.notify();
    }));
  }

  labelOf(card, focus) {
    if (card) return this.cardLabel(card) ?? "this card";
    return focus ? this.chart?.nodes.get(focus)?.label ?? "this part" : this.chart?.name ?? "this app";
  }

  subjectKind(card, focus) {
    if (card?.startsWith("f:")) return "file";
    return this.chart?.nodes.get(card ? card.slice(2) : focus)?.kind ?? "library";
  }

  cardLabel(ref) {
    if (ref?.startsWith("n:")) return this.chart?.nodes.get(ref.slice(2))?.label ?? null;
    if (ref?.startsWith("f:")) return this.chart?.files.get(ref.slice(2))?.name ?? ref.slice(2);
    return null;
  }

  fitQuestion() {
    const rows = this.isLow() ? 1 : QUESTION_ROWS;
    if (rows === this.questionRows) return;
    this.questionRows = rows;
    this.question.set_auto_grow(1, rows);
  }

  suggest(words, cx) {
    this.question.set_value(words);
    this.question.set_selected_range({ start: words.length, end: words.length });
    this.question.focus();
    cx.notify();
  }

  askView() {
    const canAsk = Boolean(this.folder) && !isFar(this);
    const conversations = conversationsOf(this.asksHere()).slice(0, 8);
    const kind = this.subjectKind(this.selected, this.focus);
    const words = this.question.value().trim();
    const isLow = this.isLow();
    return {
      field: this.question,
      scroll: this.detailsScroll,
      hasWords: Boolean(words),
      isLow,
      kind,
      arriving: this.arriving?.key ?? null,
      suggestions: isLow || conversations.length ? [] : suggestionsFor({ isCard: Boolean(this.selected), kind, words }),
      onSuggest: (words, cx) => this.suggest(words, cx),
      onFocus: () => this.question.focus(),
      isTyping: this.isTyping,
      canAsk,
      reason: isFar(this) ? "Asking about a chart needs the project on this computer." : "",
      subject: this.labelOf(this.selected, this.focus),
      conversations,
      shownId: this.shownAnswer,
      litBy: (one) => this.litBy(one.cards).size,
      replying: this.replyHere(),
      onReply: (one, cx) => this.reply(one, cx),
      onAsk: (cx) => this.ask(cx),
      onShow: (one, cx) => this.showAnswer(one, cx),
      onStop: (one, cx) => this.stopAsk(one, cx),
      model: this.modelNow(),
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
      if (this.detailsFolded) this.foldDetails(false, cx);
      this.modelCursor = Math.max(0, MODELS.findIndex((one) => one.id === this.modelNow()));
      this.modelList.focus();
    } else this.handle.focus();
    cx.notify();
  }

  pickModel(id, cx) {
    if (this.replyHere()) this.replying.model = id;
    else {
      this.askModel = id;
      store(ASK_MODEL, id);
    }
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
