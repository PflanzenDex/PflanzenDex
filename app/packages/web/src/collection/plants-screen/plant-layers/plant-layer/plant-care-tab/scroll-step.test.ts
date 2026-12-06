import { describe, expect, it } from "vitest";
import { scrollStep } from "./scroll-step";

/** Runs the steps of a page over time: each is the address part and whether the section Umtopfen is offered at that moment. */
function run(steps: readonly [part: string | null, offered: boolean][]) {
  let state: string | null = null;
  const scrolled: string[] = [];
  for (const [part, offered] of steps) {
    const step = scrollStep(state, part, offered);
    state = step.state;
    if (step.target) scrolled.push(step.target);
  }
  return scrolled;
}

describe("US-QS-32 · Q11 an address of the former part (&teil=) scrolls once per address (issue 1889)", () => {
  it("US-QS-32 the profile is scrolled to once, however often the page renders again", () => {
    expect(
      run([
        ["profil", false],
        ["profil", true],
        ["profil", true],
      ]),
    ).toEqual(["profil"]);
  });

  it("US-QS-32 Umtopfen waits until it is offered, scrolls once, and a flip of what the page offers does not scroll again", () => {
    expect(
      run([
        ["umtopfen", false],
        ["umtopfen", false],
        ["umtopfen", true],
        ["umtopfen", false],
        ["umtopfen", true],
      ]),
    ).toEqual(["umtopfen"]);
  });

  it("US-QS-32 another address scrolls again, and an address without a part resets the memory", () => {
    expect(
      run([
        ["profil", true],
        ["umtopfen", true],
        [null, true],
        ["umtopfen", true],
      ]),
    ).toEqual(["profil", "umtopfen", "umtopfen"]);
  });

  it("US-QS-32 an unknown part moves nothing", () => {
    expect(
      run([
        ["nichts", true],
        ["", true],
      ]),
    ).toEqual([]);
  });
});
