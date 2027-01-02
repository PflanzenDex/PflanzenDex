// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HintsPageSkeleton } from "./hints-page.skeleton";

afterEach(cleanup);

describe("US-QS-14 Skelett der Hinweise", () => {
  it("US-QS-14 · DS-52 the quiet line and 'Mehr erfahren' take the room they take on the loaded page", () => {
    const { container } = render(<HintsPageSkeleton label="Hinweise werden geladen …" host />);
    const help = container.querySelector(".text-sm");
    expect(help?.querySelectorAll("[data-skeleton-line]")).toHaveLength(2);
    // The second line stands in the 44 px row of the summary "Mehr erfahren", 4 px below the first.
    expect(help?.querySelector(".gap-1 > .min-h-11 [data-skeleton-line]")).toBeTruthy();
  });
});
