// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlantCare } from "./plant-care";
import { PlantCareSkeleton } from "./plant-care.skeleton";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The boxes of the part from top to bottom: the section labels, the text lines, the button and the row of the phase. */
const outline = (root: Element) =>
  [...root.querySelectorAll("h2, button, ul, .h-11, [data-skeleton-line]")]
    .filter((el) => !el.parentElement?.closest("ul"))
    .map((el) => {
      if (el.matches("button, .h-11")) return "button";
      if (el.matches("h2, .font-semibold")) return "label";
      if (el.matches("ul")) return `row of ${el.querySelectorAll("[data-skeleton-line]").length}`;
      return el.matches(".text-sm") ? "small line" : "line";
    });

/** The part itself with its code there and its data still on the way. */
async function loadingPart(phase: boolean) {
  vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
  const view = render(
    <MemoryRouter>
      <PlantCare
        api="http://api"
        token={async () => "tok"}
        specimen={{ id: "e1", name: "Aloe" }}
        phase={phase}
      />
    </MemoryRouter>,
  );
  await screen.findAllByRole("status");
  return view;
}

describe("US-QS-14 · DS-52 the shape of 'Pflege' while its chunk loads is the part's own loading state, so nothing below it moves (#1646)", () => {
  it.each([
    ["a plant", true, ["label", "line", "button", "small line", "label", "row of 2"]],
    ["a cutting", false, ["label", "line", "button", "small line"]],
  ])("US-QS-14 %s: the same boxes in the same order", async (_who, phase, boxes) => {
    const part = await loadingPart(phase);
    expect(outline(part.container)).toEqual(boxes);
    part.unmount();
    const shape = render(<PlantCareSkeleton label="Lädt …" phase={phase} />);
    await screen.findByRole("status");
    expect(outline(shape.container)).toEqual(boxes);
  });

  it("US-QS-14 · DS-57 before the skeleton shows, its boxes keep their place unseen and unheard", async () => {
    const { container } = render(<PlantCareSkeleton label="Lädt …" phase />);
    expect(screen.queryByRole("status")).toBeNull();
    const kept = container.firstElementChild as HTMLElement;
    expect(kept.getAttribute("aria-hidden")).toBe("true");
    expect(kept.classList.contains("invisible")).toBe(true);
    const before = outline(kept);
    const status = await screen.findByRole("status");
    expect(status.textContent).toBe("Lädt …");
    expect(outline(status)).toEqual(before);
    expect(container.querySelector(".invisible")).toBeNull();
  });
});
