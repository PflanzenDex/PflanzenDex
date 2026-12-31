// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PreviewSpecimen, SharingPreview as Preview } from "../../../../api/friends-api";
import { FRIENDS_KEY } from "../../../friends-subpage/friends-subpage";
import { PREVIEW_KEY, SharingPreview } from "./sharing-preview";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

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
  photo: null,
};
const cutting: PreviewSpecimen = {
  ...zebra,
  id: "s2",
  name: "Zebra – M2",
  caughtAt: null,
  isCutting: true,
  photoShared: true,
  photo: null,
};
const proposal: PreviewSpecimen = {
  id: "s3",
  speciesLatin: null,
  speciesGerman: null,
  name: "Vorschlag",
  caughtAt: "2026-06-02",
  isCutting: false,
  photoShared: false,
  photo: null,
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

/** A server that answers the preview, and the photos of `photos` (path to the bytes' answer status). */
function serverWithPhotos(preview: Preview, photos: Record<string, number> = {}) {
  const fetchFn = vi.fn<typeof fetch>(async (url) => {
    const { pathname } = new URL(String(url));
    if (pathname === "/sharing/preview") return response(200, preview);
    const status = photos[pathname];
    if (status === 200)
      return { ok: true, status, blob: async () => new Blob([new Uint8Array([1])]) } as Response;
    return response(status ?? 404, { error: { code: "sharing.photo_not_found", text: "raw" } });
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const photoCalls = (fetchFn: ReturnType<typeof serverWithPhotos>) =>
  fetchFn.mock.calls.filter(([url]) => new URL(String(url)).pathname !== "/sharing/preview");

describe("US-SOZ-04 PV-7 US-WAC-05 the preview shows the photo a friend would get as the row's thumbnail", () => {
  const withPhoto: PreviewSpecimen = { ...cutting, photo: "0a1b2c" };

  it("US-SOZ-04 PV-7 a row with a shared photo asks its thumbnail with the token and shows the picture it gets", async () => {
    URL.createObjectURL = vi.fn(() => "blob:preview");
    const fetchFn = serverWithPhotos(
      { everythingPrivate: false, specimens: [withPhoto] },
      { "/sharing/preview/s2/photo": 200 },
    );
    const { container } = show();
    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:preview"),
    );
    const [url, init] = photoCalls(fetchFn)[0] ?? [];
    expect(String(url)).toBe("http://api/sharing/preview/s2/photo?v=0a1b2c&size=thumb");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
    expect(photoCalls(fetchFn)).toHaveLength(1);
  });

  it("US-SOZ-04 PV-7 SG-PHOTO-02 without Share_Photos the drawn placeholder stays and no photo is asked for (P-05)", async () => {
    const fetchFn = serverWithPhotos({ everythingPrivate: false, specimens: [zebra, proposal] });
    const { container } = show();
    await screen.findByText("Zebra – M1");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelectorAll('[class~="size-[56px]"] svg')).toHaveLength(2);
    expect(photoCalls(fetchFn)).toEqual([]);
  });

  it("US-SOZ-04 PV-7 an answer kept offline before the field existed has no photo: the placeholder shows, nothing breaks", async () => {
    const { photo, ...old } = withPhoto;
    expect(photo).toBe("0a1b2c");
    const fetchFn = serverWithPhotos({
      everythingPrivate: false,
      specimens: [old as PreviewSpecimen],
    });
    const { container } = show();
    await screen.findByText("Zebra – M2");
    expect(container.querySelector("img")).toBeNull();
    expect(photoCalls(fetchFn)).toEqual([]);
  });

  it("US-SOZ-04 PV-7 a shared photo that is not there yet keeps the placeholder (P-08), and a failed one too (P-10)", async () => {
    const fetchFn = serverWithPhotos(
      {
        everythingPrivate: false,
        specimens: [{ ...cutting, id: "s4", name: "Zebra – M4", photo: null }, withPhoto],
      },
      { "/sharing/preview/s2/photo": 404 },
    );
    const { container } = show();
    await screen.findByText("Zebra – M4");
    await waitFor(() => expect(photoCalls(fetchFn)).toHaveLength(1));
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelectorAll('[class~="size-[56px]"] svg')).toHaveLength(2);
  });

  it("US-SOZ-04 PV-7 the row stays read-only and keeps its facts line with the photo shown", async () => {
    URL.createObjectURL = vi.fn(() => "blob:preview");
    serverWithPhotos(
      { everythingPrivate: false, specimens: [withPhoto] },
      { "/sharing/preview/s2/photo": 200 },
    );
    const { container } = show();
    const card = await screen.findByRole("region", { name: "So sehen Freunde dich" });
    await waitFor(() => expect(container.querySelector("img")).not.toBeNull());
    expect(within(card).getAllByRole("listitem").map(read)).toEqual([
      "Zebra – M2 Fangdatum unbekannt · Steckling · Foto geteilt",
    ]);
    expect(within(card).queryAllByRole("button")).toEqual([]);
    expect(within(card).queryAllByRole("link")).toEqual([]);
  });
});

describe("US-VAR-07 · US-SOZ-04 the preview shows the variegation events a friend would see (owner decision 2026-12-31)", () => {
  it("US-VAR-07 under the plants, one group named after each plant with events: type and date, newest first", async () => {
    const variegationEvents = [
      { type: "reverted_green_leaf", date: "2026-12-20" },
      { type: "variegated_leaf", date: "2026-11-02" },
    ] as const;
    server({ everythingPrivate: false, specimens: [{ ...zebra, variegationEvents }, cutting] });
    show();
    const card = await screen.findByRole("region", { name: "So sehen Freunde dich" });
    const group = await within(card).findByRole("region", { name: "Zebra – M1" });
    expect(within(group).getByRole("heading", { level: 4 }).textContent).toBe("Zebra – M1");
    expect(within(group).getByText("Panaschierung")).toBeTruthy();
    expect(within(group).getAllByRole("listitem").map(read)).toEqual([
      "Ganz grünes Blatt 20.12.2026",
      "Panaschiertes Blatt 02.11.2026",
    ]);
    // A plant without events gets no group, and nothing in the group can be pressed.
    expect(within(card).queryByRole("region", { name: "Zebra – M2" })).toBeNull();
    expect(within(group).queryAllByRole("button")).toEqual([]);
    expect(within(group).queryAllByRole("link")).toEqual([]);
  });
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
    // US-QS-32 · SG-TYPE-08: the German name is the heading, the scientific name stands below it in italics.
    expect(groups.map(read)).toEqual(["Zebra-Haworthie", "Art unbekannt"]);
    expect(within(card).getByText("Haworthia fasciata").tagName).toBe("I");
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

  it("US-SOZ-04 PV-5 'Everything private' says so, with the way to the switch (F-0373), and shows no specimen", async () => {
    server({ everythingPrivate: true, specimens: [] });
    show();
    expect(await screen.findByText("Alles privat ist an: Freunde sehen nichts.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zu den Einstellungen" }).getAttribute("href")).toBe(
      "/account/settings/privacy",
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
    expect(hasErrorMark(within(card).getByRole("alert"))).toBe(true); // SG-STATE-03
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
