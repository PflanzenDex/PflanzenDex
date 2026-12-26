// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { beginAppStart } from "@/shared/ui/skeleton.delayed";
import { StartFrame } from "./start-frame";

/* Holds the chunk of the mode's body back, so the test sees the first frame of a cold start as a slow network shows it. */
const chunk = vi.hoisted(() => {
  let arrive = () => {};
  const held = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  return { held, arrive: () => arrive() };
});
vi.mock(
  "@/app/destinations/collection-area/collection-mode-body/collection-mode-body",
  async (original) => {
    await chunk.held;
    return original();
  },
);

afterEach(cleanup);

describe("US-QS-32 a cold start of Sammlung keeps its shape while the body's chunk is on its way (SG-STATE-02, issue 2252)", () => {
  it('US-QS-32 · SG-STATE-02 /collection: the title, the room of "+" and of the switch stand from the first frame, the body of the mode follows', async () => {
    const end = beginAppStart();
    try {
      const { container } = render(
        <MemoryRouter initialEntries={[`${PATHS.collection}?view=species`]}>
          <StartFrame />
        </MemoryRouter>,
      );
      const main = container.querySelector("main") as HTMLElement;
      expect(screen.getByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
      expect(container.querySelector("[data-app-bar-slot] .size-11")).not.toBeNull();
      expect(main.querySelector(".h-\\[52px\\]")).not.toBeNull();
      expect(within(main).queryByRole("status")).toBeNull();

      chunk.arrive();
      expect((await within(main).findByRole("status")).textContent).toContain(
        "Arten werden geladen …",
      );
    } finally {
      end();
    }
  });
});
