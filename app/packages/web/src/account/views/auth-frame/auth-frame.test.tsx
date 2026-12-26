// @vitest-environment jsdom
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuthFrame } from "./auth-frame";
import table from "../views.de.json";

/** The rendered frame as DOM, so the tests read it the way the user sees it (structure and attributes, not the markup text). */
function renderFrame(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToString(
    <AuthFrame>
      <p>Inhalt</p>
    </AuthFrame>,
  );
  return host;
}

/** The band of the drawing and the value lines: the one region of the frame. */
function bandOf(host: HTMLElement): HTMLElement {
  const band = host.querySelector<HTMLElement>('[role="region"]');
  if (!band) throw new Error("the frame has no region");
  return band;
}

describe("auth frame value lines (US-QS-14)", () => {
  it("US-QS-14 the three value lines render on a phone too, and their list carries no hidden class (owner decision Q-156)", () => {
    const host = renderFrame();
    const lines = [...host.querySelectorAll("li")].map((li) => li.textContent);
    expect(lines).toEqual([
      "Sammle deine Pflanzen wie Karten",
      "Miss Wachstum gegen deine eigene Geschichte",
      "Tausche Stecklinge mit Freunden",
    ]);
    const list = host.querySelector("ul");
    expect(list?.classList.contains("list-none")).toBe(true);
    expect(list?.classList.contains("hidden")).toBe(false);
  });

  it("US-QS-14 US-QS-32 the band holds the drawing and the value lines and has no height cap and no own scroll on any size (the page scrolls as one view)", () => {
    const band = bandOf(renderFrame());
    expect(band.querySelector("svg")).not.toBeNull();
    expect(band.querySelector("ul")).not.toBeNull();
    for (const name of [
      "max-h-[36dvh]",
      "overflow-y-auto",
      "overscroll-contain",
      "md:max-h-none",
      "md:overflow-visible",
    ]) {
      expect(band.classList.contains(name), name).toBe(false);
    }
    expect(band.classList.contains("md:justify-center")).toBe(true);
  });

  it("US-QS-14 the band names itself with a German text from the message table on every size", () => {
    const band = bandOf(renderFrame());
    expect(band.getAttribute("aria-label")).toBe(table["frame.region"]);
    expect(band.getAttribute("aria-label")?.length ?? 0).toBeGreaterThan(0);
  });

  it("US-QS-14 US-QS-32 the band is no tab stop: it never scrolls, so it has no tabindex (replaces the rule of issue 2124)", () => {
    const band = bandOf(renderFrame());
    expect(band.hasAttribute("tabindex")).toBe(false);
  });
});
