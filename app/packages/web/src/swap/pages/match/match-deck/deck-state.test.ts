import type { MatchCard, MatchEntry } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import { cardTitle, countOf, deckReducer, initialDeck, laterCards } from "./deck-state";

const c = (id: string, extra: Partial<MatchCard> = {}) =>
  ({
    offerId: id,
    speciesGerman: null,
    speciesLatin: null,
    ownerName: "Ben",
    ...extra,
  }) as MatchCard;
const entry = (card: MatchCard, answer: "no" | "later", state: MatchEntry["state"] = "open") =>
  ({
    offerId: card.offerId,
    answer,
    answeredOn: "2026-10-18",
    state,
    card: state === "open" ? card : null,
  }) as MatchEntry;
const no = (card: MatchCard) => ({
  type: "no" as const,
  card,
  answeredOn: "2026-10-18",
});
const later = (card: MatchCard) => ({
  type: "later" as const,
  card,
  answeredOn: "2026-10-18",
});
const ids = (cards: readonly MatchCard[]) => cards.map((x) => x.offerId);

describe("US-TAU-02 deck state", () => {
  it("US-TAU-02 Nein and Später move on, create entries and leave no line over a card", () => {
    let s = initialDeck([c("a"), c("b"), c("c")]);
    s = deckReducer(s, no(c("a")));
    s = deckReducer(s, later(c("b")));
    expect([s.pos, countOf(s, "no"), countOf(s, "later"), s.notice]).toEqual([2, 1, 1, null]);
  });

  it("US-TAU-02 US-TAU-03 a taken-back Yes puts its card in front and leaves no request counted", () => {
    let s = initialDeck([c("a"), c("b")], [], 4);
    s = deckReducer(s, { type: "yes", offerId: "a", notice: null });
    expect([s.pos, s.requested, s.notice]).toEqual([1, 5, null]);
    s = deckReducer(s, { type: "undo", card: c("a") });
    expect([s.pos, s.requested, ids(s.round)]).toEqual([0, 4, ["a", "b"]]);
  });

  it("US-TAU-02 the card of a Yes is the card in front again also after further answers", () => {
    let s = initialDeck([c("a"), c("b"), c("c")]);
    s = deckReducer(s, { type: "yes", offerId: "a", notice: null });
    s = deckReducer(s, no(c("b")));
    s = deckReducer(s, { type: "undo", card: c("a") });
    expect([ids(s.round), s.pos, countOf(s, "no")]).toEqual([["b", "a", "c"], 1, 1]);
  });

  it("US-TAU-02 the card of a Yes comes back after the Later cards started a new round", () => {
    let s = initialDeck([c("a"), c("b")]);
    s = deckReducer(s, { type: "yes", offerId: "a", notice: null });
    s = deckReducer(s, later(c("b")));
    s = deckReducer(s, { type: "again" });
    s = deckReducer(s, { type: "undo", card: c("a") });
    expect([ids(s.round), s.pos, s.requested]).toEqual([["a", "b"], 0, 0]);
  });

  it("US-TAU-03 a Yes that found the request already open shows its notice and counts the request", () => {
    let s = initialDeck([c("a"), c("b")]);
    s = deckReducer(s, { type: "yes", offerId: "a", notice: "Schon angefragt" });
    expect([s.requested, s.notice]).toEqual([1, "Schon angefragt"]);
  });

  it("US-TAU-03 a refusal keeps the card and shows the error; an unavailable offer moves on", () => {
    let s = initialDeck([c("a"), c("b")]);
    s = deckReducer(s, { type: "refused", error: "x" });
    expect([s.pos, s.error]).toEqual([0, "x"]);
    s = deckReducer(s, { type: "gone", notice: "weg" });
    expect([s.pos, s.error, s.notice]).toEqual([1, null, "weg"]);
  });

  it("US-TAU-02 a refusal keeps the notice, which lies over no card", () => {
    let s = initialDeck([c("a"), c("b"), c("c")]);
    s = deckReducer(s, { type: "gone", notice: "weg" });
    s = deckReducer(s, { type: "refused", error: "x" });
    expect([s.notice, s.error]).toEqual(["weg", "x"]);
  });

  it("US-TAU-06 passing the refusal card takes the message away and changes nothing else", () => {
    let s = initialDeck([c("a"), c("b")], [], 2);
    s = deckReducer(s, { type: "gone", notice: "weg" });
    const before = deckReducer(s, { type: "refused", error: "x" });
    expect(deckReducer(before, { type: "dismiss" })).toEqual({ ...before, error: null });
  });

  it("US-TAU-02 the Später cards form the next round", () => {
    let s = initialDeck([c("a")]);
    s = deckReducer(s, later(c("a")));
    expect(laterCards(s).map((x) => x.offerId)).toEqual(["a"]);
    s = deckReducer(s, { type: "again" });
    expect([s.round.map((x) => x.offerId), s.pos, laterCards(s).length]).toEqual([["a"], 0, 1]);
  });

  it("US-TAU-02 P-10 a reload starts the count from the server, a Yes adds one and the next round keeps it", () => {
    let s = initialDeck([c("a"), c("b")], [], 4);
    expect(s.requested).toBe(4);
    s = deckReducer(s, { type: "yes", offerId: "a", notice: null });
    expect(s.requested).toBe(5);
    // A Yes that finds the offer already requested counts too: the request exists now, so a reload would count it.
    s = deckReducer(s, { type: "yes", offerId: "b", notice: "already" });
    expect(s.requested).toBe(6);
    expect(deckReducer(s, { type: "again" }).requested).toBe(6);
    expect(initialDeck([c("a")]).requested).toBe(0);
  });

  it("P-08 a card without any name is called unknown", () => {
    expect(cardTitle(c("a"))).toBe("Art unbekannt");
    expect(cardTitle(c("a", { speciesLatin: "Aloe vera" }))).toBe("Aloe vera");
  });
});

describe("US-TAU-06 lists of answers in the deck state", () => {
  it("US-TAU-06 Reconsider turns a declined entry into a card at the end; Remove only drops the entry", () => {
    let s = initialDeck([c("b")], [entry(c("a"), "no"), entry(c("x"), "later", "unavailable")]);
    s = deckReducer(s, { type: "reconsider", offerId: "a" });
    expect([s.round.map((x) => x.offerId), s.entries.map((e) => e.offerId)]).toEqual([
      ["b", "a"],
      ["x"],
    ]);
    s = deckReducer(s, { type: "remove", offerId: "x" });
    expect(s.entries).toEqual([]);
    expect(s.round).toHaveLength(2);
  });

  it("US-TAU-06 an entry of an ended offer has no card, so it is never shown again or put in the deck", () => {
    const s = initialDeck(
      [],
      [entry(c("x"), "later", "unavailable"), entry(c("w"), "no", "wish_done")],
    );
    expect(laterCards(s)).toEqual([]);
    expect(deckReducer(s, { type: "reconsider", offerId: "x" }).round).toEqual([]);
  });

  it("US-TAU-06 the next round shows each Later card once, also when the deck brings it back by itself", () => {
    const s = initialDeck([c("a"), c("b")], [entry(c("a"), "later"), entry(c("z"), "later")]);
    const again = deckReducer(s, { type: "again" });
    expect(again.round.map((x) => x.offerId)).toEqual(["z", "a", "b"]);
  });
});
