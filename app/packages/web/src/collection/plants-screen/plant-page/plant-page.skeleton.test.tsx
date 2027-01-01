// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlantPageSkeleton } from "./plant-page.skeleton";
import { UnreadPlant } from "./plant-page.states";

afterEach(cleanup);

/** The markup of a page without what differs for good reason: generated ids and the mark of a route fallback. */
const shapeOf = (container: HTMLElement) =>
  container.innerHTML.replace(/ (id|aria-labelledby|data-route-fallback)="[^"]*"/g, "");

const direct = { status: "pending", error: null, retry: vi.fn() } as unknown as Parameters<
  typeof UnreadPlant
>[0]["direct"];

describe("US-QS-14 issue 1697 · the plant page while its code is on its way (DS-52, DS-55)", () => {
  it("US-QS-14 issue 1697 · is the page's own pending state, so nothing moves when the code arrives", async () => {
    const back = { label: "Zurück zur Sammlung", onBack: vi.fn() };
    const page = render(
      <MemoryRouter>
        <UnreadPlant back={back} direct={direct} />
      </MemoryRouter>,
    );
    await screen.findByRole("status");
    const pending = shapeOf(page.container);
    cleanup();

    const fallback = render(
      <MemoryRouter>
        <PlantPageSkeleton />
      </MemoryRouter>,
    );
    await screen.findByRole("status");
    expect(shapeOf(fallback.container)).toBe(pending);
    expect(screen.getByRole("heading", { level: 1 }).hasAttribute("data-route-fallback")).toBe(
      true,
    );
  });
});
