// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Species } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { SpeciesActions } from "./species-actions";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

const species = {
  id: "a1",
  latinName: "Aloe vera",
  germanName: "Echte Aloe",
  difficulty: 2,
  standardLevel: 2,
  lightDemandLux: 15_000,
  softLeaf: null,
} as unknown as Species;
const zones = [
  { id: "z1", name: "Stecklinge", luxCeiling: 5_000, ppfd: null, sortOrder: 1, daylight: false },
  { id: "z2", name: "Fensterbank", luxCeiling: 40_000, ppfd: null, sortOrder: 2, daylight: true },
];
const token = async () => "tok";

type Account = {
  caught?: readonly string[];
  wished?: readonly string[];
  failOwnership?: boolean;
  refuse?: string;
};
/** A server with these caught species and open wishes; a sent wish joins the open ones. */
function server(account: Account = {}) {
  const wished = [...(account.wished ?? [])];
  const sent: unknown[] = [];
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/pokedex/ownership") {
        if (account.failOwnership) return answer({ error: { code: "internal.error" } }, 500);
        const caught = (account.caught ?? []).map((id) => ({ speciesId: id }));
        return answer({ ownership: { caught, unidentified: [] } });
      }
      if (path === "/wishes/candidates")
        return answer({ candidates: wished.map((name) => ({ name })) });
      if (path === "/light-zones") return answer({ zones });
      if (path === "/wishes" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { name: string };
        sent.push(body);
        if (account.refuse) return answer({ error: { code: account.refuse } }, 409);
        wished.push(body.name);
        return answer({ wish: { id: "w1", ...body } }, 201);
      }
      return answer({}, 404);
    }),
  );
  return { sent };
}
const show = (onAdd = vi.fn()) => {
  render(<SpeciesActions api="http://api" token={token} species={species} onAdd={onAdd} />);
  return onAdd;
};
const button = (name: string) => screen.queryByRole("button", { name });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-05 · US-WUN-01 the actions of the species page (F-0043, Q-143)", () => {
  it("US-BES-05 · US-WUN-01 a species without a plant and without a wish offers 'Wunsch erfassen' and, plain, 'Pflanze anlegen'", async () => {
    server();
    const onAdd = show();
    const wish = await screen.findByRole("button", { name: "Wunsch erfassen" });
    const add = screen.getByRole("button", { name: "Pflanze anlegen" });
    expect(wish.classList.contains("bg-accent")).toBe(true);
    expect(add.classList.contains("bg-accent")).toBe(false);
    await userEvent.click(add);
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it("US-BES-05 a caught species offers 'Weitere Pflanze anlegen' alone", async () => {
    server({ caught: ["a1"] });
    show();
    expect(await screen.findByRole("button", { name: "Weitere Pflanze anlegen" })).toBeTruthy();
    expect(button("Wunsch erfassen")).toBeNull();
    expect(button("Pflanze anlegen")).toBeNull();
  });

  it("US-BES-05 · US-WUN-01 a wished species offers 'Pflanze anlegen' alone, the name compared without case (FR-WUN-06)", async () => {
    server({ wished: ["aloe  VERA"] });
    show();
    expect(await screen.findByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
    expect(button("Wunsch erfassen")).toBeNull();
  });

  it("US-BES-05 · US-WUN-01 a wish named by the German name counts as wished too (FR-WUN-06)", async () => {
    server({ wished: ["echte  ALOE"] });
    show();
    expect(await screen.findByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
    expect(button("Wunsch erfassen")).toBeNull();
  });

  it("US-ONB-09 · US-BES-05 with the wishlist switched off no wish is offered or read and 'Pflanze anlegen' is the tinted action (P-12)", async () => {
    server();
    render(
      <FeaturesProvider features={{ wishlist: false }}>
        <SpeciesActions api="http://api" token={token} species={species} onAdd={vi.fn()} />
      </FeaturesProvider>,
    );
    const add = await screen.findByRole("button", { name: "Pflanze anlegen" });
    expect(add.classList.contains("bg-accent")).toBe(true);
    expect(button("Wunsch erfassen")).toBeNull();
    const asked = vi.mocked(fetch).mock.calls.map(([url]) => new URL(String(url)).pathname);
    expect(asked).not.toContain("/wishes/candidates");
  });

  it("US-WUN-01 one tap records the wish with the names, the difficulty and the derived zone, says so and keeps the focus on the page", async () => {
    const { sent } = server();
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Wunsch erfassen" }));
    // US-QS-32 · SG-TYPE-08: the German name leads, the scientific one in italics.
    const said = await screen.findByText(/gesichert\.$/);
    expect(said.textContent).toBe("Wunsch „Echte Aloe (Aloe vera)“ gesichert.");
    expect(said.querySelector("i")?.textContent).toBe("Aloe vera");
    expect(sent).toEqual([
      { name: "Aloe vera", german: "Echte Aloe", difficulty: 2, targetZoneId: "z2" },
    ]);
    await waitFor(() => expect(button("Wunsch erfassen")).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Pflanze anlegen" })),
    );
  });

  it("US-WUN-01 · US-QS-32 · SG-STATE-03 a refused wish says why under the error mark and keeps the offer (P-10)", async () => {
    server({ refuse: "wish.name_taken" });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Wunsch erfassen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toBe("");
    expect(hasErrorMark(alert)).toBe(true);
    expect(button("Wunsch erfassen")).toBeTruthy();
  });

  it("US-BES-05 when the account cannot be read both ways are offered, never none (P-10)", async () => {
    server({ failOwnership: true });
    show();
    expect(await screen.findByRole("button", { name: "Wunsch erfassen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
  });
});
