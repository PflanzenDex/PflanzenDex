// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SpeciesPageSkeleton } from "./species-page.skeleton";

afterEach(cleanup);

describe("SpeciesPageSkeleton (US-QS-32, US-BES-01, DS-52, DS-53, DS-57)", () => {
  it("US-QS-32 · a fast load shows no status, the blocks show after the delay as exactly one status with the given label", async () => {
    render(<SpeciesPageSkeleton label="Katalog wird geladen …" />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Katalog wird geladen …");
  });

  it("US-QS-32 · issue 2252 the shape has the heading line, the search field, the quick filters and three object rows", async () => {
    const { container } = render(<SpeciesPageSkeleton label="Katalog wird geladen …" />);
    await screen.findByRole("status");
    const rows = container.querySelector("ul") as HTMLElement;
    expect(rows.getAttribute("aria-hidden")).toBe("true");
    expect(rows.querySelectorAll('li [class~="size-[56px]"]')).toHaveLength(3);
    // Above the rows: two blocks in the line of the heading, the field, then the two filters, all decorative.
    const above = [...container.querySelectorAll(".animate-pulse")].filter(
      (b) => !rows.contains(b),
    );
    expect(above).toHaveLength(5);
    expect(above.every((b) => b.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(above.every((b) => b.className.includes("h-11"))).toBe(true);
  });
});
