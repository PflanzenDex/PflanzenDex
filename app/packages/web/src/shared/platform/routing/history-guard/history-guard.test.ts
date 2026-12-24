import { describe, expect, it, vi } from "vitest";
import type { NavigateFunction } from "react-router";
import {
  BELOW,
  belowFor,
  belowOf,
  historyGuard,
  isBelow,
  stackEntries,
  stateFlag,
} from "./history-guard";

const LAYER = historyGuard({ fromApp: "layerFromApp", guard: "layerGuard" });
const FORM = historyGuard({ fromApp: "formFromApp", guard: "formGuard" });
const LIST = { pathname: "/collection", search: "?view=plants" };
const PLANT = { pathname: "/collection/plant/e1", search: "?tab=pflege", hash: "" };

describe("US-QS-15 history guard · the flags of a state", () => {
  it("US-QS-15 stateFlag reads a flag only when it is the boolean true", () => {
    expect(stateFlag({ layerGuard: true }, "layerGuard")).toBe(true);
    expect(stateFlag({ layerGuard: "true" }, "layerGuard")).toBe(false);
    expect(stateFlag({ layerGuard: 1 }, "layerGuard")).toBe(false);
    expect(stateFlag(null, "layerGuard")).toBe(false);
  });

  it("US-QS-15 belowOf reads the address of the entry below, and null when the state names none", () => {
    expect(belowOf({ [BELOW]: LIST })).toEqual(LIST);
    expect(belowOf({})).toBeNull();
    expect(belowOf(undefined)).toBeNull();
  });

  it("US-QS-15 belowFor takes the address the state names first, then the named entry, then the fallback", () => {
    const fallback = vi.fn(() => LIST);
    expect(belowFor({ [BELOW]: PLANT }, LIST, fallback)).toEqual(PLANT);
    expect(belowFor({}, PLANT, fallback)).toEqual(PLANT);
    expect(belowFor({}, null, fallback)).toEqual(LIST);
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it("US-QS-15 isBelow compares the path and the query, and never matches without an entry below", () => {
    expect(isBelow({ pathname: "/collection", search: "?view=plants" }, LIST)).toBe(true);
    expect(isBelow({ pathname: "/collection", search: "" }, LIST)).toBe(false);
    expect(isBelow({ pathname: "/other", search: "?view=plants" }, LIST)).toBe(false);
    expect(isBelow(LIST, null)).toBe(false);
  });
});

describe("US-QS-15 history guard · each kind of entry has its own flags", () => {
  it("US-QS-15 a layer's and a form's entries and guard states carry their own flags, not the other's", () => {
    expect(LAYER.entryState(LIST)).toEqual({ layerFromApp: true, [BELOW]: LIST });
    expect(FORM.entryState(LIST)).toEqual({ formFromApp: true, [BELOW]: LIST });
    expect(LAYER.guardState(true)).toEqual({
      layerGuard: true,
      keepFocus: true,
      layerFromApp: true,
    });
    expect(FORM.guardState(false)).toEqual({
      formGuard: true,
      keepFocus: true,
      formFromApp: false,
    });
    expect(LAYER.isGuard(FORM.guardState(true))).toBe(false);
    expect(FORM.isGuard(LAYER.guardState(true))).toBe(false);
    expect(LAYER.isFromApp({ formFromApp: true })).toBe(false);
    expect(LAYER.isFromApp(LAYER.entryState(null))).toBe(true);
  });

  it("US-QS-15 the guard of a layer or a form is pushed with the app flag of the entry below it", () => {
    const navigate = vi.fn() as unknown as NavigateFunction;
    LAYER.pushGuard(navigate, PLANT, true);
    expect(navigate).toHaveBeenCalledWith(PLANT, { state: LAYER.guardState(true) });
  });

  it("US-QS-15 reopen puts the entry back above the entry below it, then pushes its guard on it", () => {
    const navigate = vi.fn() as unknown as NavigateFunction;
    FORM.reopen(navigate, { at: PLANT, below: LIST });
    expect(navigate).toHaveBeenNthCalledWith(1, PLANT, { state: FORM.entryState(LIST) });
    expect(navigate).toHaveBeenNthCalledWith(2, PLANT, { state: FORM.guardState(true) });
  });

  it("US-QS-15 landedBelow holds only a Back onto the entry below, and never a Back onto a guard", () => {
    const landed = { pathname: "/collection", search: "?view=plants" };
    expect(LAYER.landedBelow({ type: "POP", state: {}, landed, below: LIST })).toBe(true);
    expect(LAYER.landedBelow({ type: "PUSH", state: {}, landed, below: LIST })).toBe(false);
    expect(
      LAYER.landedBelow({ type: "POP", state: LAYER.guardState(true), landed, below: LIST }),
    ).toBe(false);
    expect(
      LAYER.landedBelow({ type: "POP", state: { formGuard: true }, landed, below: LIST }),
    ).toBe(true);
    expect(LAYER.landedBelow({ type: "POP", state: {}, landed, below: null })).toBe(false);
  });
});

describe("US-QS-15 history guard · the stack below a reload", () => {
  it("US-QS-15 stackEntries replaces the entry with the list, then pushes each entry above it in order", () => {
    const navigate = vi.fn() as unknown as NavigateFunction;
    const above = { at: PLANT, state: LAYER.entryState(LIST) };
    stackEntries(navigate, { ...LIST, hash: "" }, [above]);
    expect(navigate).toHaveBeenNthCalledWith(1, { ...LIST, hash: "" }, { replace: true });
    expect(navigate).toHaveBeenNthCalledWith(2, PLANT, { state: above.state });
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it("US-QS-15 stackEntries with no entry above only replaces the entry with the list", () => {
    const navigate = vi.fn() as unknown as NavigateFunction;
    stackEntries(navigate, { ...LIST, hash: "#top" }, []);
    expect(navigate).toHaveBeenCalledExactlyOnceWith({ ...LIST, hash: "#top" }, { replace: true });
  });
});
