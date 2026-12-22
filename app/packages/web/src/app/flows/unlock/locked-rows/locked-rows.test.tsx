// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UnlockEntry } from "../model/unlock-api";
import { UnlocksProvider } from "../model/unlocks/unlocks";
import { LockedRows } from "./locked-rows";
import { FUNCTION_PURPOSES } from "../../onboarding/function-overview/function-layer/function-purposes";

const token = async () => "tok";
const swapping = {
  id: "swapping",
  state: "locked",
  announced: true,
  reasons: [{ kind: "specimens", needed: 5, have: 2 }],
  ways: [{ kind: "add_specimens", missing: 3 }],
  mayUnlockNow: true,
} as UnlockEntry;
const entry = (id: string, ways: UnlockEntry["ways"]) => ({ ...swapping, id, ways }) as UnlockEntry;
const plantWay = { kind: "add_specimens", missing: 4 } as const;
const waitWay = { kind: "wait", days: 28, unlockDate: "2027-01-19" } as const;
/** Only time opens it: listed first on purpose, so the order of the groups is not the order of the data. */
const yearInReview = entry("year_in_review", [waitWay]);
/** Plants or time open it: any way needs plants, so it is in the group of the plants. */
const friends = entry("friends", [plantWay, waitWay]);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The rows of the locked functions for these lock states, on the full page or inside a destination (`only`). */
async function show(functions: UnlockEntry[], only?: readonly string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ functions }))),
  );
  render(
    <MemoryRouter>
      <UnlocksProvider api="http://api" token={token}>
        <LockedRows {...(only ? { only } : {})} />
      </UnlocksProvider>
    </MemoryRouter>,
  );
  await screen.findAllByRole("link");
}
const purpose = FUNCTION_PURPOSES.swapping ?? "";
const headings = () => screen.getAllByRole("heading").map((h) => h.textContent);
const names = (region: string) =>
  within(screen.getByRole("region", { name: region }))
    .getAllByRole("link")
    .map((l) => l.querySelector(".font-semibold")?.textContent);

describe("US-QS-32 · issue 2389 a locked row opens its lock page and shows the chevron (SG-TOUCH-02)", () => {
  const rows = async () => {
    await show([swapping]);
    return screen.getByRole("link", { name: /Tauschbörse/ });
  };

  it("US-QS-32 the row is a link to the lock page that ends with the decorative chevron", async () => {
    const link = await rows();
    expect(link.getAttribute("href")).toBe("/unlock/swapping");
    const icon = link.querySelector("svg.lucide-chevron-right");
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(link.lastElementChild).toBe(icon);
  });

  it("US-QS-32 · US-ONB-05 · SG-STATE-04 the row says its name, what the function does and then the condition, and stays 44 px high", async () => {
    const link = await rows();
    expect(link.textContent).toBe(`Tauschbörse ${purpose} Braucht noch 3\u00a0Pflanzen.`);
    expect(link.className).toContain("min-h-11");
  });

  it("US-QS-32 · SG-LIST-04 · F-0031 three levels: the semibold name, the purpose in body text and the condition as the muted meta line", async () => {
    const link = await rows();
    expect(within(link).getByText("Tauschbörse").className).toContain("font-semibold");
    const body = within(link).getByText(purpose);
    expect(body.className).toContain("text-base");
    expect(body.className).not.toContain("text-muted-foreground");
    const meta = within(link).getByText(/^Braucht noch 3.Pflanzen\.$/);
    expect(meta.closest(".text-sm")?.className).toContain("text-muted-foreground");
  });

  it("US-QS-32 · SG-TYPE-05 the purpose wraps and is never cut", async () => {
    const body = within(await rows()).getByText(purpose);
    expect(body.className).not.toMatch(/truncate|line-clamp|whitespace-nowrap/);
  });
});

describe("US-ONB-05 · US-QS-32 the page of the locked functions says how each group opens (Q-53)", () => {
  const PLANTS = "Öffnet sich mit deinen Pflanzen";
  const TIME = "Öffnet sich mit der Zeit";

  it("US-ONB-05 two groups, plants first: any way that needs plants against every way that only waits", async () => {
    await show([yearInReview, swapping, friends]);
    expect(headings()).toEqual([PLANTS, TIME]);
    expect(names(PLANTS)).toEqual(["Tauschbörse", "Freunde"]);
    expect(names(TIME)).toEqual(["Jahresrückblick"]);
    expect(screen.queryByText("Noch gesperrt")).toBeNull();
  });

  it("US-ONB-05 only a group with entries shows", async () => {
    await show([yearInReview]);
    expect(headings()).toEqual([TIME]);
    cleanup();
    await show([swapping]);
    expect(headings()).toEqual([PLANTS]);
  });

  it("US-ONB-05 inside a destination the rows keep the one heading Noch gesperrt", async () => {
    await show([yearInReview, swapping], ["year_in_review", "swapping"]);
    expect(headings()).toEqual(["Noch gesperrt"]);
    expect(names("Noch gesperrt")).toEqual(["Jahresrückblick", "Tauschbörse"]);
  });
});
