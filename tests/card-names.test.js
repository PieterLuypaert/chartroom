import { describe, expect, test } from "bun:test";
import { nameOn } from "../mods/chartroom/card-names.js";

const named = (label, more = {}) => ({ label, ...more });

describe("a card's name", () => {
  test("stays on one line where it fits", () => {
    expect(nameOn(named("Tests"), 188, false)).toMatchObject({ lines: ["Tests"], isCut: false });
    expect(nameOn(named("Your code editor"), 160, true)).toMatchObject({ lines: ["Your code editor"], isCut: false });
  });

  test("takes a second line where it does not, broken between words", () => {
    expect(nameOn(named("Chart panel in Herdr", { isOpenable: true }), 188, false)).toMatchObject({ lines: ["Chart panel in", "Herdr"], isCut: false });
    expect(nameOn(named("Drawing and staying current", { isOpenable: true }), 236, false)).toMatchObject({ lines: ["Drawing and staying", "current"], isCut: false });
    expect(nameOn(named("Chart panel in Herdr"), 160, true)).toMatchObject({ lines: ["Chart panel in", "Herdr"], isCut: false });
  });

  test("keeps every word, in order, also when it is too long for two lines", () => {
    const label = "Everything the panel shows about a card once it is picked";
    const { lines, isCut } = nameOn(named(label), 188, false);
    expect(lines.length).toBe(2);
    expect(lines.join(" ")).toBe(label);
    expect(isCut).toBe(true);
  });

  test("does not break a word that is too long by itself", () => {
    expect(nameOn(named("averyveryverylongfilename.test.js"), 188, false)).toMatchObject({ lines: ["averyveryverylongfilename.test.js"], isCut: true });
    expect(nameOn(named("averyveryverylongfilename.test.js of it"), 188, false)).toMatchObject({ lines: ["averyveryverylongfilename.test.js", "of it"], isCut: true });
  });

  test("leaves room for the arrow of a card that opens", () => {
    expect(nameOn(named("Details and impacts"), 188, false).lines.length).toBe(1);
    expect(nameOn(named("Details and impacts", { isOpenable: true }), 188, false).lines).toEqual(["Details and", "impacts"]);
  });

  test("is worked out once per card, and again for another width or name", () => {
    const card = named("Chart panel in Herdr", { isOpenable: true });
    const first = nameOn(card, 188, false);
    expect(nameOn(card, 188, false)).toBe(first);
    expect(nameOn(card, 236, false).lines).toEqual(["Chart panel in Herdr"]);
    card.label = "Panel";
    expect(nameOn(card, 236, false).lines).toEqual(["Panel"]);
  });

  test("is worked out once for each width the card gets, and again when the card is renamed", () => {
    const card = named("Chart panel in Herdr", { isOpenable: true });
    const [narrow, wide] = [nameOn(card, 188, false), nameOn(card, 236, false)];
    expect([narrow.lines.length, wide.lines.length]).toEqual([2, 1]);
    expect(nameOn(card, 188, false)).toBe(narrow);
    expect(nameOn(card, 236, false)).toBe(wide);
    card.label = "Tests";
    expect(nameOn(card, 188, false).lines).toEqual(["Tests"]);
  });
});
