// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PreviewSpecimen, SharingPreview as Preview } from "../../../../api/friends-api";
import { FRIENDS_KEY } from "../../friends-page";
import { PREVIEW_KEY, SharingPreview } from "./sharing-preview";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const read = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

const zebra: PreviewSpecimen = {
  id: "s1",
  speciesLatin: "Haworthia fasciata",
  speciesGerman: "Zebra-Haworthie",
  name: "Zebra – M1",
  caughtAt: "2026-05-01",
  isCutting: false,
  photoShared: false,
};
const cutting: PreviewSpecimen = {
  ...zebra,
  id: "s2",
  name: "Zebra – M2",
  caughtAt: null,
  isCutting: true,
  photoShared: true,
};
const proposal: PreviewSpecimen = {
  id: "s3",
  speciesLatin: null,
  speciesGerman: null,
  name: "Vorschlag",
  caughtAt: "2026-06-02",
  isCutting: false,
  photoShared: false,
};

function server(...answers: (Preview | "fail")[]) {
  const queue = [...answers];
  const fetchFn = vi.fn<typeof fetch>(async () => {
    const answer = queue.length > 1 ? queue.shift() : queue[0];
    return answer === "fail"
      ? response(500, { error: { code: "internal", text: "raw" } })
      : response(200, answer);
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}

const show = (onShare?: () => void) =>
  render(
    <MemoryRouter>
      <SharingPreview api="http://api" token={token} {...(onShare ? { onShare } : {})} />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-SOZ-04 PV-7 the preview 'So sehen Freunde dich'", () => {
  it("US-SOZ-04 PV-7 one labelled section, one row per shared specimen grouped by species, read-only", async () => {
    const fetchFn = server({ everythingPrivate: false, specimens: [zebra, cutting, proposal] });
    show();
    const card = await screen.findByRole("region", { name: "So sehen Freunde dich" });
    await within(card).findByText("Zebra – M1");
    expect(new URL(String(fetchFn.mock.calls[0]?.[0])).pathname).toBe("/sharing/preview");
    expect(within(card).getByRole("heading", { level: 3 }).textContent).toBe(
      "So sehen Freunde dich",
    );
    expect(within(card).getByText("Vorschau")).toBeTruthy();
    const groups = within(card).getAllByRole("heading", { level: 4 });
    expect(groups.map(read)).toEqual(["Zebra-Haworthie · Haworthia fasciata", "Art unbekannt"]);
    const rows = within(card).getAllByRole("listitem");
    expect(rows.map(read)).toEqual([
      "Zebra – M1 Gefangen am 01.05.2026 · Foto nicht geteilt",
      "Zebra – M2 Fangdatum unbekannt · Steckling · Foto geteilt",
      "Vorschlag Gefangen am 02.06.2026 · Foto nicht geteilt",
    ]);
    // Nothing to press: no switch, link or button of its own (P-05).
    expect(within(card).queryAllByRole("switch")).toEqual([]);
    expect(within(card).queryAllByRole("link")).toEqual([]);
    expect(within(card).queryAllByRole("button")).toEqual([]);
  });

  it("US-SOZ-04 PV-3 an unknown species reads 'Art unbekannt' and an unknown caught date 'Fangdatum unbekannt' (P-08)", async () => {
    server({ everythingPrivate: false, specimens: [{ ...proposal, caughtAt: null }] });
    show();
    const card = await screen.findByRole("region", { name: "So sehen Freunde dich" });
    expect(
      await within(card).findByRole("heading", { level: 4, name: "Art unbekannt" }),
    ).toBeTruthy();
    expect(within(card).getByText(/Fangdatum unbekannt/)).toBeTruthy();
  });

  it("US-SOZ-04 PV-5 'Everything private' says so, with the way to the switch, and shows no specimen", async () => {
    server({ everythingPrivate: true, specimens: [] });
    show();
    expect(await screen.findByText("Alles privat ist an: Freunde sehen nichts.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zu den Einstellungen" }).getAttribute("href")).toBe(
      "/account/settings",
    );
    expect(screen.queryByText(/Du teilst noch nichts/)).toBeNull();
  });

  it("US-SOZ-04 PV-6 nothing shared: one line and one action that leads to the switches (P-09)", async () => {
    server({ everythingPrivate: false, specimens: [] });
    const onShare = vi.fn();
    show(onShare);
    expect(await screen.findByText("Du teilst noch nichts. Freunde sehen nichts.")).toBeTruthy();
    expect(screen.queryByText(/Alles privat ist an/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Pflanzen teilen" }));
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it("US-SOZ-04 PV-6 without a plant there is no switch to lead to, so the line stands without an action", async () => {
    server({ everythingPrivate: false, specimens: [] });
    show();
    expect(await screen.findByText("Du teilst noch nichts. Freunde sehen nichts.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-SOZ-04 PV-10 a failed load says so in the card and can be tried again (P-10)", async () => {
    const fetchFn = server("fail", { everythingPrivate: false, specimens: [zebra] });
    show();
    const card = await screen.findByRole("region", { name: "So sehen Freunde dich" });
    expect(
      await within(card).findByText(/Die Vorschau konnte gerade nicht geladen werden/),
    ).toBeTruthy();
    await userEvent.click(
      within(card).getByRole("button", { name: "Erneut versuchen: So sehen Freunde dich" }),
    );
    expect(await within(card).findByText("Zebra – M1")).toBeTruthy();
    expect(within(card).queryByText(/konnte gerade nicht geladen/)).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("US-SOZ-04 PV-8 the preview is read under the key of the friends page, so the page's reload reads it again", () => {
    expect(PREVIEW_KEY.slice(0, FRIENDS_KEY.length)).toEqual([...FRIENDS_KEY]);
  });
});
