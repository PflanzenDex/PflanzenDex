// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MoreHelpSkeleton } from "./more-help-skeleton";

afterEach(cleanup);

describe("US-QS-14 Skelett der Hilfezeile mit 'Mehr erfahren'", () => {
  it("US-QS-14 · DS-52 one line of small text and the 44 px row of the summary below it", () => {
    const { container } = render(<MoreHelpSkeleton />);
    const help = container.querySelector('[data-skeleton="more-help"]');
    expect(help?.querySelectorAll("[data-skeleton-line]")).toHaveLength(2);
    expect(help?.querySelector(".gap-1 > .min-h-11 [data-skeleton-line]")).toBeTruthy();
  });
});
