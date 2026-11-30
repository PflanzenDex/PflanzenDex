// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { PLANT_TAB_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import {
  LAYER_EXTRA,
  LAYER_PARTS,
  extraEntriesOf,
  stepsBack,
  withExtraEntries,
  withoutLayer,
} from "./use-layer.history";

describe("US-QS-15 issue 2147 · the list a layer closes to", () => {
  it("US-QS-15 issue 2147 · withoutLayer drops sheet and the layer's own parts, and keeps the list behind the layer", () => {
    expect(
      withoutLayer(
        "?view=plants&from=40&sheet=plant-e1&tab=pflege&teil=profil&course=leaves&vfrom=2&verlauf=3&ofrom=1&lfrom=4",
      ),
    ).toBe("?view=plants&from=40&lfrom=4");
  });

  it("US-QS-15 issue 2147 · a layer on an address without other parts leaves the bare list address", () => {
    expect(withoutLayer("?sheet=plant-e1&tab=standort")).toBe("");
  });

  it("US-QS-15 issue 2147 · LAYER_PARTS names the tab of the plant layer, so the list drops it too", () => {
    expect(LAYER_PARTS).toContain(PLANT_TAB_PARAM);
  });
});

describe("US-QS-15 issue 2713 · the entries a view pushed above the layer's own entry", () => {
  afterEach(() => window.history.replaceState(null, ""));

  it("US-QS-15 issue 2713 · extraEntriesOf reads a positive whole number and nothing else", () => {
    expect(extraEntriesOf({ [LAYER_EXTRA]: 2 })).toBe(2);
    expect(extraEntriesOf(null)).toBe(0);
    expect(extraEntriesOf({})).toBe(0);
    for (const bad of [0, -1, 1.5, Number.NaN, "1", true, null]) {
      expect(extraEntriesOf({ [LAYER_EXTRA]: bad })).toBe(0);
    }
  });

  it("US-QS-15 issue 2713 · withExtraEntries adds up, keeps the rest of the state and drops the key at 0", () => {
    const layer = { layerFromApp: true, layerBelow: { pathname: "/", search: "" } };
    const one = withExtraEntries(layer, 1);
    expect(one).toEqual({ ...layer, [LAYER_EXTRA]: 1 });
    expect(withExtraEntries(one, 1)).toEqual({ ...layer, [LAYER_EXTRA]: 2 });
    expect(withExtraEntries(one, -1)).toEqual(layer);
    expect(LAYER_EXTRA in withExtraEntries(one, -1)).toBe(false);
    // A count that was never set cannot go below 0, and a missing state gives a state.
    expect(withExtraEntries(layer, -1)).toEqual(layer);
    expect(withExtraEntries(null, 1)).toEqual({ [LAYER_EXTRA]: 1 });
  });

  it("US-QS-15 issue 2713 · stepsBack is the layer's own entry plus the entries above it", () => {
    expect(stepsBack(null)).toBe(1);
    expect(stepsBack({ layerFromApp: true })).toBe(1);
    expect(stepsBack({ [LAYER_EXTRA]: 1 })).toBe(2);
    expect(stepsBack({ [LAYER_EXTRA]: 3 })).toBe(4);
  });

  it("US-QS-15 issue 2713 · stepsBack never goes below the first entry of the page, and at least one step", () => {
    window.history.replaceState({ idx: 1 }, "");
    expect(stepsBack({ [LAYER_EXTRA]: 1 })).toBe(1);
    window.history.replaceState({ idx: 2 }, "");
    expect(stepsBack({ [LAYER_EXTRA]: 1 })).toBe(2);
    expect(stepsBack({ [LAYER_EXTRA]: 3 })).toBe(2);
    window.history.replaceState({ idx: 0 }, "");
    expect(stepsBack({ [LAYER_EXTRA]: 1 })).toBe(1);
  });
});
