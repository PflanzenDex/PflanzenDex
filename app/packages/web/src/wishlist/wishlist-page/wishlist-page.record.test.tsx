// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { releaseSheetExits } from "@/shared/testing/sheet-exit";
import { WishlistPage } from "./wishlist-page";
import { candidate, fakeServer, list, response, token, view } from "./wishlist-page.test-helpers";

// US-QS-32 (#1947): the form of a new wish is a sheet on the wishlist; it picks a species, prefills the zone and records
// the wish; every refusal stays at the field it names, in the German text of its code (P-10).
beforeEach(() => localStorage.clear());
afterEach(() => {
  releaseSheetExits();
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const open = (url = "/?sheet=new-wish") =>
  view(<WishlistPage api="http://api" token={token} />, url);

/** Picks the species the fake catalog answers with ("Efeutute") in the sheet. */
const pick = async () => {
  await screen.findByRole("heading", { name: "Neuer Wunsch" });
  await userEvent.type(screen.getByLabelText("Art suchen"), "Epi");
  await userEvent.click(await screen.findByRole("button", { name: /Epipremnum aureum/ }));
};
const save = () => userEvent.click(screen.getByRole("button", { name: "Wunsch sichern" }));
const refusal = (status: number, code: string, text: string, details?: unknown) => () =>
  response(status, { error: { code, text, ...(details ? { details } : {}) } });
const describedText = (el: HTMLElement) =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

describe("US-QS-32 · US-WUN-01 recording a wish", () => {
  it("US-QS-32 sends the picked species with the prefilled zone, reloads the list, closes the sheet and names the new wish", async () => {
    const fetchFn = fakeServer(list([candidate()]), () => response(201, { wish: { id: "w2" } }));
    open();
    await pick();
    // The first wish starts with the emptiest zone (z3 holds 1 plant, z2 holds 3).
    expect((screen.getByLabelText("Ziel-Lichtzone (optional)") as HTMLSelectElement).value).toBe(
      "z3",
    );
    await save();
    const post = await vi.waitFor(() => {
      const found = fetchFn.mock.calls.find(([, init]) => init?.method === "POST");
      expect(found).toBeTruthy();
      return found;
    });
    expect(JSON.parse(String(post?.[1]?.body))).toEqual(
      expect.objectContaining({ name: "Epipremnum aureum", targetZoneId: "z3" }),
    );
    expect((post?.[1]?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
    // The saved wish stands in the list, the sheet is closed and its form is gone (US-QS-22).
    expect(await screen.findByRole("link", { name: /Efeutute/ })).toBeTruthy();
    expect(screen.queryByText("Korbmarante")).toBeNull();
    await waitFor(() => expect(screen.queryByLabelText("Art suchen")).toBeNull());
    // US-QS-32 · SG-TYPE-08: the saved line leads with the German name, the scientific one in italics.
    const saved = await screen.findByText(/gesichert\.$/);
    expect(saved.textContent).toBe("Wunsch „Efeutute (Epipremnum aureum)“ gesichert.");
    expect(saved.querySelector("i")?.textContent).toBe("Epipremnum aureum");
  });

  it("US-QS-32 · F-0171 an empty send is said at 'Art suchen' and nothing is sent", async () => {
    const fetchFn = fakeServer(list([candidate()]), () => response(201, { wish: {} }));
    open();
    await screen.findByRole("heading", { name: "Neuer Wunsch" });
    await save();
    const search = screen.getByLabelText("Art suchen");
    expect(search.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(search)).toContain("Wähle eine Art oder gib einen eigenen Namen ein.");
    await vi.waitFor(() => expect(document.activeElement).toBe(search));
    expect(fetchFn.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("US-QS-32 · FR-WUN-06 a second wish for the same species is refused with the German text, the pick stays, no success is shown", async () => {
    fakeServer(list([candidate()]), refusal(409, "wish.name_taken", "roh vom Server"));
    open();
    await pick();
    await save();
    const text = await screen.findByText(/Einen Wunsch mit diesem Namen gibt es schon/);
    expect(text.textContent).not.toContain("roh vom Server");
    // The pick stays, so the keeper can change the species (SG-FORM-03).
    expect(screen.getByRole("button", { name: "Art ändern" })).toBeTruthy();
    expect(screen.queryByText(/gesichert/)).toBeNull();
  });

  it("US-QS-32 a refusal of the zone is marked at the zone menu and keeps the value", async () => {
    fakeServer(
      list([candidate()]),
      refusal(404, "light_zone.not_found", "Diese Lichtzone gibt es nicht."),
    );
    open();
    await pick();
    await userEvent.selectOptions(screen.getByLabelText("Ziel-Lichtzone (optional)"), "z2");
    await save();
    const zone = screen.getByLabelText("Ziel-Lichtzone (optional)") as HTMLSelectElement;
    await vi.waitFor(() => expect(zone.getAttribute("aria-invalid")).toBe("true"));
    expect(describedText(zone)).toContain("gibt es nicht");
    expect(zone.value).toBe("z2");
  });

  it("US-QS-32 a refusal that names a field of Mehr Angaben marks that field", async () => {
    fakeServer(
      list([candidate()]),
      refusal(422, "input.invalid", "Eine Eingabe ist ungültig.", [
        { field: "imageUrl", code: "input.invalid" },
      ]),
    );
    open();
    await pick();
    await save();
    const url = screen.getByLabelText("Bild-Adresse (optional)");
    await vi.waitFor(() => expect(url.getAttribute("aria-invalid")).toBe("true"));
    expect(document.activeElement).toBe(url);
  });

  it("US-WUN-01 · DS-49 a refusal that names no field stays in an alert that takes the focus, in the German text of its code", async () => {
    fakeServer(list([candidate()]), refusal(500, "system.unexpected", "NullPointer at line 3"));
    open();
    await pick();
    await save();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("unerwarteter Fehler");
    expect(alert.textContent).not.toContain("NullPointer");
    await vi.waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it("US-WUN-01 · FR-QG-11 an unreachable server shows the app's network text in the alert that takes the focus", async () => {
    fakeServer(list([candidate()]), () => Promise.reject(new TypeError("Failed to fetch")));
    open();
    await pick();
    await save();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Der Server ist gerade nicht erreichbar");
    await vi.waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it("US-WUN-01 · US-QS-15 · DS-50 the save button is held while the write runs, so a double tap writes once", async () => {
    let release: (r: Response) => void = () => {};
    const fetchFn = fakeServer(
      list([candidate()]),
      () => new Promise<Response>((resolve) => (release = resolve)),
    );
    open();
    await pick();
    const button = screen.getByRole("button", { name: "Wunsch sichern" }) as HTMLButtonElement;
    await userEvent.click(button);
    await vi.waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
    expect(button.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(button);
    release(new Response(JSON.stringify({ wish: { id: "w2" } }), { status: 201 }));
    await screen.findByRole("link", { name: /Efeutute/ });
    expect(fetchFn.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  });
});
