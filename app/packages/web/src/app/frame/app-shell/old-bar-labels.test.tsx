// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useForgetOldBarLabels } from "./old-bar-labels";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function Host() {
  useForgetOldBarLabels();
  return null;
}

describe("US-QS-32 the shell forgets the stored copy of the old bar (issue 2778)", () => {
  it("US-QS-32 removes the key of the old bar labels and leaves every other key", () => {
    window.localStorage.setItem("pflanzendex.bar-labels", '[{"label":"Heute","show":"always"}]');
    window.localStorage.setItem("pflanzendex.collection-view", "plants");
    render(<Host />);
    expect(window.localStorage.getItem("pflanzendex.bar-labels")).toBeNull();
    expect(window.localStorage.getItem("pflanzendex.collection-view")).toBe("plants");
  });

  it("US-QS-32 does nothing where the key is not there", () => {
    render(<Host />);
    expect(window.localStorage.length).toBe(0);
  });
});
