import { describe, expect, it } from "vitest";
import {
  PLANT_TAB_PARAM,
  WISHLIST_MODE_ADDRESS,
} from "@/shared/patterns/navigation/navigation/navigation";
import { OPENS, opensOf } from "./today-destinations";

describe("US-QS-32 · F-0021 a task leads to what its button names (SG-COPY-02, P-09)", () => {
  it("US-QS-32 · F-0021 the wishlist task leads to the wishlist mode of the Sammlung, not to the plants", () => {
    expect(opensOf({ id: "buffer:z2", kind: "buffer_low", target: "wishlist" })).toEqual({
      address: WISHLIST_MODE_ADDRESS,
    });
    expect(WISHLIST_MODE_ADDRESS).toBe("/collection?view=wishlist");
  });

  it("US-QS-32 · F-0021 the check of a lamp leads to the page of that lamp, so the lamp is in view", () => {
    expect(
      opensOf({ id: "equipment-check:lamp-7", kind: "equipment_check_due", target: "equipment" }),
    ).toEqual({
      address: "/collection/device/lamp-7",
    });
  });

  it("US-QS-32 · F-0021 a device task without a device id leads to the mode Geräte", () => {
    expect(
      opensOf({ id: "equipment:any", kind: "equipment_check_due", target: "equipment" }),
    ).toEqual({
      address: "/collection?view=equipment",
    });
  });

  it("US-QS-04 a conspicuous plant leads to its own page", () => {
    expect(
      opensOf({
        id: "conspicuous:e1",
        kind: "measurement_conspicuous",
        target: "treatments",
        specimenId: "e1",
      }),
    ).toEqual({ address: "/collection/plant/e1" });
  });

  it("US-VAR-08 a variegation warning opens the variegation history of its plant", () => {
    const item = { id: "variegation:e1", kind: "variegation_warning", target: "variegation" };
    expect(opensOf({ ...item, specimenId: "e1" } as never)).toEqual({
      address: `/collection/plant/e1?${PLANT_TAB_PARAM}=verlauf&course=variegation`,
    });
  });

  it("US-QS-32 · F-0021 the other tasks keep their place: pages of Heute, the phases, the Sammlung", () => {
    expect(opensOf({ id: "treatment:a", kind: "treatment_due", target: "treatments" })).toEqual({
      page: "treatments",
    });
    expect(opensOf({ id: "hint:a:x", kind: "specimen_incomplete", target: "hints" })).toEqual({
      page: "hints",
    });
    expect(opensOf({ id: "phase:a", kind: "phase_deviation", target: "care_phases" })).toEqual({
      view: "carePhases",
    });
    expect(OPENS.collection).toEqual({ view: "collection" });
  });
});
