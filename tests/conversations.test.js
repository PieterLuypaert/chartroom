import { describe, expect, test } from "bun:test";
import { answerToReplyTo, conversationsOf } from "../mods/chartroom/conversations.js";

const ids = (asks) => conversationsOf(asks).map((one) => [one.id, ...one.asks.map(({ id }) => id)]);

describe("conversationsOf", () => {
  test("leaves questions that follow none in the order they came, each by itself", () => {
    expect(ids([{ id: "30" }, { id: "10" }, { id: "20" }])).toEqual([["30", "30"], ["10", "10"], ["20", "20"]]);
    expect(ids([])).toEqual([]);
  });

  test("puts replies under the first question in the order they were asked, where the newest of them stands", () => {
    const asks = [{ id: "50", follows: "30" }, { id: "40" }, { id: "30", follows: "10" }, { id: "20" }, { id: "10" }];
    expect(ids(asks)).toEqual([["10", "10", "30", "50"], ["40", "40"], ["20", "20"]]);
  });

  test("orders by when a question was asked, not by how its number is spelled", () => {
    expect(ids([{ id: "100", follows: "9" }, { id: "9" }])).toEqual([["9", "9", "100"]]);
  });

  test("keeps two replies to one answer together, as after a failed one", () => {
    const asks = [{ id: "3", follows: "1" }, { id: "2", follows: "1", status: "failed" }, { id: "1" }];
    expect(ids(asks)).toEqual([["1", "1", "2", "3"]]);
  });

  test("starts at the oldest it has when the one before is gone", () => {
    expect(ids([{ id: "3", follows: "2" }, { id: "2", follows: "1" }])).toEqual([["2", "2", "3"]]);
  });

  test("ends on records that follow each other", () => {
    expect(ids([{ id: "1", follows: "2" }, { id: "2", follows: "1" }, { id: "3", follows: "3" }]).flat().sort()).toEqual(["1", "1", "2", "2", "3", "3"]);
  });

  test("leaves the list it is given as it was", () => {
    const asks = [{ id: "2", follows: "1" }, { id: "1" }];
    conversationsOf(asks);
    expect(asks.map(({ id }) => id)).toEqual(["2", "1"]);
  });
});

describe("answerToReplyTo", () => {
  test("is the last answer, past questions that got none", () => {
    expect(answerToReplyTo([{ id: "1", status: "done" }, { id: "2", status: "done" }, { id: "3", status: "failed" }, { id: "4", status: "stopped" }]).id).toBe("2");
  });

  test("is none while one is on its way, or without an answer", () => {
    expect(answerToReplyTo([{ id: "1", status: "done" }, { id: "2", status: "asking" }])).toBeNull();
    expect(answerToReplyTo([{ id: "1", status: "failed" }])).toBeNull();
  });
});
