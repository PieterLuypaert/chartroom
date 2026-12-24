import { describe, expect, test } from "bun:test";
import { withHeadings } from "../mods/chartroom/answer-text.js";

describe("the titles of an answer", () => {
  test("a line that is only bold becomes a heading, without its colon", () => {
    expect(withHeadings("It draws.\n\n**How it works:**\n1. Reads\n2. Draws\n\n**Watch out**\n- It costs")).toBe("It draws.\n\n#### How it works\n1. Reads\n2. Draws\n\n#### Watch out\n- It costs");
    expect(withHeadings("**Watch out**:")).toBe("#### Watch out");
  });

  test("a title before a sentence becomes a heading over it", () => {
    expect(withHeadings("**What it does:** The first step.\nIt goes on.")).toBe("#### What it does\n\nThe first step.\nIt goes on.");
    expect(withHeadings("**Relies on**: `parts.js`")).toBe("#### Relies on\n\n`parts.js`");
  });

  test("two of them on lines under each other become two headings", () => {
    expect(withHeadings("**Relies on:** `a.js`.\n**Relied on by:** `b.js`.")).toBe("#### Relies on\n\n`a.js`.\n#### Relied on by\n\n`b.js`.");
  });

  test("bold that is no title stays as it was written", () => {
    for (const text of [
      "**Project scan** gathers the facts.",
      "The scan uses the\n**Chart builder**\nto draw.",
      "- **draw/lay.js**: places the cards",
      "1. **Reads:** the code",
      "It **makes the map** for you.",
      `**${"A whole sentence in bold ".repeat(3)}**`,
      "****",
      "**Not closed",
      "",
    ]) expect(withHeadings(text)).toBe(text);
  });

  test("code stays as it was written, and titles go on after it", () => {
    const code = "```md\n\n**How it works:**\n~~~\n\n**Still code**\n```";
    expect(withHeadings(`${code}\n\n**Watch out:**`)).toBe(`${code}\n\n#### Watch out`);
    expect(withHeadings("````\n```\n\n**Code**\n````")).toBe("````\n```\n\n**Code**\n````");
  });

  test("done twice is done once", () => {
    const once = withHeadings("**What it does:** Draws.\n\n**Watch out:**\n- Slow");
    expect(withHeadings(once)).toBe(once);
  });
});
