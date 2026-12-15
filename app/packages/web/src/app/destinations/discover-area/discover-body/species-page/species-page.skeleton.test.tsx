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

  it("US-QS-32 · the shape has the search field and three hit rows of three blocks, all decorative", async () => {
    const { container } = render(<SpeciesPageSkeleton label="Katalog wird geladen …" />);
    await screen.findByRole("status");
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1 + 3 * 3);
  });
});
