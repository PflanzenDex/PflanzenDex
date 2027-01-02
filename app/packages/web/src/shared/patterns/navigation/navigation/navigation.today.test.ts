import { describe, expect, it } from "vitest";
import {
  TODAY_SECTIONS,
  formerTodayAddress,
  todayAddress,
  todaySectionOf,
  todaySectionTitle,
  treatmentAddress,
  treatmentIdOf,
  viewTitle,
} from "./navigation";
import { PLAN_PLANT_PARAM, planTreatmentAddress } from "./today-sections";
import { withoutLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";

describe("US-QS-18 · DS-58 the lists of Heute are pages of its stack", () => {
  it("US-QS-18 every list has the address /today/<name>, and the address gives the list back", () => {
    for (const section of TODAY_SECTIONS) {
      expect(todayAddress(section)).toBe(`/today/${section}`);
      expect(todaySectionOf(`/today/${section}`)).toBe(section);
    }
  });

  it("US-QS-04 the plan for one plant is the sheet above the treatments, and the plant leaves the address with the sheet", () => {
    const address = planTreatmentAddress("a b");
    expect(address).toBe("/today/treatments?sheet=plan&planfor=a%20b");
    const { search } = new URL(address, "http://app.invalid");
    expect(new URLSearchParams(search).get(PLAN_PLANT_PARAM)).toBe("a b");
    expect(withoutLayer(search)).toBe("");
  });

  it("US-QS-18 a trailing slash is ignored, as the router ignores it: /today/watering/ is the page Gießen, /today/ is Heute", () => {
    expect(todaySectionOf("/today/watering/")).toBe("watering");
    expect(todaySectionOf("/today/hints//")).toBe("hints");
    expect(todaySectionOf("/today/")).toBeNull();
    expect(formerTodayAddress("/today/", "?sheet=hints", "")).toBe("/today/hints");
    expect(formerTodayAddress("/today/", "", "#giessen")).toBe("/today/watering");
    expect(formerTodayAddress("/today/watering/", "?sheet=hints", "")).toBeNull();
  });

  it("US-QS-18 no other path names a list: not Heute itself, not an unknown name, not a deeper path", () => {
    for (const other of ["/today", "/today/", "/today/gibt-es-nicht", "/today/watering/x", "/x"])
      expect(todaySectionOf(other)).toBeNull();
  });

  it("US-BEH-01 one treatment has the address /today/treatments/<id>, and only that address names it", () => {
    expect(treatmentAddress("a b")).toBe("/today/treatments/a%20b");
    expect(treatmentIdOf("/today/treatments/a%20b")).toBe("a b");
    expect(treatmentIdOf("/today/treatments/t1/")).toBe("t1");
    for (const other of ["/today/treatments", "/today/treatments/t1/x", "/today/watering/t1"])
      expect(treatmentIdOf(other)).toBeNull();
    expect(viewTitle("/today/treatments/t1")).toBe("Behandlung – PflanzenDéx");
  });

  it("US-QS-18 every list has the title the page and the chevron of the bar show", () => {
    expect(TODAY_SECTIONS.map(todaySectionTitle)).toEqual([
      "Behandlungen",
      "Gießen",
      "Fehlt noch",
      "Jubiläen",
      "Neu bei Freunden",
      "Weitere Funktionen",
    ]);
  });
});

describe("US-QS-18 · F-0103 the former addresses of the lists lead to their page", () => {
  it.each([
    ["?sheet=treatments", "", "/today/treatments"],
    ["?sheet=watering", "", "/today/watering"],
    ["?sheet=hints", "", "/today/hints"],
    ["?sheet=news", "", "/today/news"],
    ["?sheet=anniversaries", "", "/today/anniversaries"],
    ["?sheet=locked", "", "/today/locked"],
    ["?sheet=tasks", "", "/today"],
    ["", "#behandlungen", "/today/treatments"],
    ["", "#giessen", "/today/watering"],
    ["", "#fehlt-noch", "/today/hints"],
  ])("US-QS-18 /today%s%s leads to %s", (search, hash, to) => {
    expect(formerTodayAddress("/today", search, hash)).toBe(to);
  });

  it("US-QS-18 the plan keeps its sheet above the page Behandlungen, and other query parts stay", () => {
    expect(formerTodayAddress("/today", "?sheet=plan", "")).toBe("/today/treatments?sheet=plan");
    expect(formerTodayAddress("/today", "?tasks=watering&sheet=hints", "")).toBe(
      "/today/hints?tasks=watering",
    );
    expect(formerTodayAddress("/today", "?tasks=watering&sheet=tasks", "")).toBe(
      "/today?tasks=watering",
    );
  });

  it("US-QS-18 an unknown anchor or sheet, a page of its own and another path change nothing", () => {
    expect(formerTodayAddress("/today", "", "#gibt-es-nicht")).toBeNull();
    expect(formerTodayAddress("/today", "?sheet=gibt-es-nicht", "")).toBeNull();
    expect(formerTodayAddress("/today", "?tasks=watering", "")).toBeNull();
    expect(formerTodayAddress("/today/treatments", "?sheet=plan", "")).toBeNull();
    expect(formerTodayAddress("/collection", "?sheet=treatments", "")).toBeNull();
  });
});
