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
  QUALITY_ETIOLATED,
  QUALITY_HEALTHY,
} from "./index";

describe("FR-QG-12 shared vocabularies of the kernel", () => {
  it("keeps the literal value behind each named constant", () => {
    expect(QUALITY_HEALTHY).toBe("healthy");
    expect(QUALITY_ETIOLATED).toBe("etiolated");
    expect(ANSWER_ACCEPT).toBe("accept");
    expect(ANSWER_DECLINE).toBe("decline");
    expect(MATCH_ANSWER_LATER).toBe("later");
    expect(DUE_TODAY).toBe("today");
  });

  it("keeps the owning arrays with their values and order", () => {
    expect(QUALITIES).toEqual(["healthy", "etiolated"]);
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
