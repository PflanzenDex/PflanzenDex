import { describe, expect, it } from "vitest";
import {
  ANSWER_ACCEPT,
  ANSWER_DECISIONS,
  ANSWER_DECLINE,
  DUE_TODAY,
  MATCH_ANSWERS,
  MATCH_ANSWER_LATER,
  MATCH_ANSWER_NO,
  QUALITIES,
  QUALITY_CONSPICUOUS,
  QUALITY_ETIOLATED,
  QUALITY_HEALTHY,
} from "./index";
import {
  DECK_NUMBER_MAX,
  FIRST_ADULT_ZONE,
  GROWTH_SIGNAL_CONSPICUOUS,
  GROWTH_SIGNAL_ETIOLATED,
  SPECIMEN_STATUS_ARCHIVED,
  SPECIMEN_STATUS_CUTTING,
  SPECIMEN_STATUS_PLANT,
  SWAP_ACTIONS,
  SWAP_ACTION_CANCEL,
  SWAP_ACTION_DECLINE,
  SWAP_ACTION_PROPOSE,
  WISH_STATUS_BOUGHT,
  ZONE_FILTER_MAX,
  ZONE_FILTER_MIN,
} from "../index";

describe("FR-QG-12 shared vocabularies of the kernel", () => {
  it("keeps the literal value behind each named constant", () => {
    expect(QUALITY_HEALTHY).toBe("healthy");
    expect(QUALITY_ETIOLATED).toBe("etiolated");
    expect(QUALITY_CONSPICUOUS).toBe("conspicuous");
    expect(ANSWER_ACCEPT).toBe("accept");
    expect(ANSWER_DECLINE).toBe("decline");
    expect(MATCH_ANSWER_LATER).toBe("later");
    expect(DUE_TODAY).toBe("today");
  });

  it("keeps the owning arrays with their values and order", () => {
    expect(QUALITIES).toEqual(["healthy", "etiolated", "conspicuous"]);
    expect(ANSWER_DECISIONS).toEqual(["accept", "decline"]);
    expect(MATCH_ANSWERS).toEqual(["no", "later"]);
  });

  it("names every constant that its array owns", () => {
    expect(QUALITIES).toContain(QUALITY_HEALTHY);
    expect(QUALITIES).toContain(QUALITY_ETIOLATED);
    expect(ANSWER_DECISIONS).toContain(ANSWER_ACCEPT);
    expect(ANSWER_DECISIONS).toContain(ANSWER_DECLINE);
    expect(MATCH_ANSWERS).toContain(MATCH_ANSWER_LATER);
  });

  it("names the match answer no with its value (FR-QG-12)", () => {
    expect(MATCH_ANSWER_NO).toBe("no");
    expect(MATCH_ANSWERS).toContain(MATCH_ANSWER_NO);
  });
});

describe("FR-QG-12 per-value constants keep their literal values", () => {
  it("names each swap action and match answer by its value", () => {
    expect(SWAP_ACTION_PROPOSE).toBe("propose");
    expect(SWAP_ACTION_DECLINE).toBe("decline");
    expect(SWAP_ACTION_CANCEL).toBe("cancel");
    expect(SWAP_ACTIONS).toEqual(["accept", "decline", "propose", "cancel", "withdraw"]);
    expect(MATCH_ANSWER_NO).toBe("no");
    expect(MATCH_ANSWER_LATER).toBe("later");
  });

  it("names the growth signal, the specimen statuses and the bought wish by their values", () => {
    expect(GROWTH_SIGNAL_ETIOLATED).toBe("etiolated");
    expect(GROWTH_SIGNAL_CONSPICUOUS).toBe("conspicuous");
    expect(SPECIMEN_STATUS_PLANT).toBe("plant");
    expect(SPECIMEN_STATUS_CUTTING).toBe("cutting");
    expect(SPECIMEN_STATUS_ARCHIVED).toBe("archived");
    expect(WISH_STATUS_BOUGHT).toBe("bought");
  });

  it("keeps the deck limit and the zone filter bounds (US-ENT-07)", () => {
    expect(DECK_NUMBER_MAX).toBe(1000);
    expect(ZONE_FILTER_MIN).toBe(2);
    expect(ZONE_FILTER_MIN).toBe(FIRST_ADULT_ZONE);
    expect(ZONE_FILTER_MAX).toBe(4);
  });
});
