// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UnlockEntry } from "../model/unlock-api";
import { UnlocksProvider } from "../model/unlocks/unlocks";
import { LockedRows } from "./locked-rows";

const token = async () => "tok";
const swapping = {
  id: "swapping",
  state: "locked",
  announced: true,
  reasons: [{ kind: "specimens", needed: 5, have: 2 }],
  ways: [{ kind: "add_specimens", missing: 3 }],
  mayUnlockNow: true,
} as UnlockEntry;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · issue 2389 a locked row opens its lock page and shows the chevron (SG-TOUCH-02)", () => {
  const rows = async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ functions: [swapping] }))),
    );
    render(
      <MemoryRouter>
        <UnlocksProvider api="http://api" token={token}>
          <LockedRows />
        </UnlocksProvider>
      </MemoryRouter>,
    );
    return screen.findByRole("link", { name: /Tauschbörse/ });
  };

  it("US-QS-32 the row is a link to the lock page that ends with the decorative chevron", async () => {
    const link = await rows();
    expect(link.getAttribute("href")).toBe("/unlock/swapping");
    const icon = link.querySelector("svg.lucide-chevron-right");
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(link.lastElementChild).toBe(icon);
  });

  it("US-QS-32 · F-0031 the chevron adds no word to the name of the row: the function is its title, the condition its sentence, and the row stays 44 px high", async () => {
    const link = await rows();
    expect(link.textContent).toBe("Tauschbörse Braucht noch 3\u00a0Pflanzen.");
    expect(link.className).toContain("min-h-11");
  });

  it("US-QS-32 · F-0031 the sentence is the meta line of the row and ends with a full stop", async () => {
    const link = await rows();
    expect(within(link).getByText(/^Braucht noch 3.Pflanzen\.$/)).toBeTruthy();
    expect(within(link).getByText("Tauschbörse").className).not.toContain("text-sm");
  });
});
