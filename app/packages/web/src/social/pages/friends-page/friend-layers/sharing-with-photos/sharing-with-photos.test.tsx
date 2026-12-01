// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import type { FriendsData } from "../../../../api/friends-api";
import { SharingWithPhotos } from "./sharing-with-photos";

// US-QS-32 SG-LIST-03 US-SOZ-04: the switch rows of "Was Freunde sehen" show the keeper's own latest photo of each plant
// (own account, private plants too) and keep the drawn placeholder where a plant has none.
const PHOTO = (id: string) => `/specimens/${id}/measurements/m-${id}/photo?v=v-${id}`;
const card = (id: string, photo: boolean) => ({
  id,
  photo: photo ? { url: PHOTO(id), date: "2026-10-01" } : null,
});

/** Three plants: p1 is private and has a photo, p2 is shared and has none, p3 is shared and has a photo. */
const data = {
  requests: { incoming: [], outgoing: [] },
  friends: [],
  specimens: [
    { id: "p1", speciesId: "sp1", name: "Monstera", status: "plant" },
    { id: "p2", speciesId: "sp2", name: "Aloe", status: "plant" },
    { id: "p3", speciesId: "sp3", name: "Farn", status: "plant" },
  ],
  shared: [
    { specimenId: "p2", photos: false },
    { specimenId: "p3", photos: false },
  ],
} as unknown as FriendsData;

/**
 * The server of the cards and the photos: `pages` are the answers of `/specimens/cards` in order, `cards` refuses them
 * with `"fail"`, `photo` is the status of every picture.
 */
function server(pages: readonly unknown[], options: { cards?: "fail"; photo?: number } = {}) {
  const requested: { path: string; query: URLSearchParams; auth: string | undefined }[] = [];
  let next = 0;
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const u = new URL(String(url));
    requested.push({
      path: u.pathname,
      query: u.searchParams,
      auth: (init?.headers as Record<string, string> | undefined)?.["Authorization"],
    });
    if (u.pathname === "/specimens/cards")
      return options.cards === "fail"
        ? new Response(JSON.stringify({ error: { code: "x", text: "raw" } }), { status: 500 })
        : new Response(JSON.stringify(pages[next++]), { status: 200 });
    if (options.photo !== undefined && options.photo !== 200)
      return new Response(JSON.stringify({ error: { code: "specimen.not_found", text: "x" } }), {
        status: options.photo,
      });
    return { ok: true, status: 200, blob: async () => new Blob([new Uint8Array([1])]) } as Response;
  });
  vi.stubGlobal("fetch", fetchFn);
  return { requested };
}

const show = () =>
  render(
    <MemoryRouter>
      <AnnouncerProvider>
        <SharingWithPhotos
          data={data}
          api="http://api"
          token={async () => "tok"}
          onWritten={vi.fn()}
        />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

const placeholders = (container: HTMLElement) =>
  container.querySelectorAll('[class~="size-[56px]"] svg').length;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 SG-LIST-03 the switch rows show the keeper's own photo of each plant", () => {
  it("US-QS-32 a plant with a photo shows it as the thumbnail, a private plant too; the thumbnail is asked with the token", async () => {
    URL.createObjectURL = vi.fn(() => "blob:own");
    const { requested } = server([
      { cards: [card("p1", true), card("p2", false), card("p3", true)], total: 3, next: null },
    ]);
    const { container } = show();
    await waitFor(() => expect(container.querySelectorAll("img")).toHaveLength(2));
    expect([...container.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual([
      "blob:own",
      "blob:own",
    ]);
    const photos = requested.filter((r) => r.path.endsWith("/photo"));
    expect(photos.map((r) => r.path).sort()).toEqual([
      "/specimens/p1/measurements/m-p1/photo",
      "/specimens/p3/measurements/m-p3/photo",
    ]);
    for (const r of photos) {
      expect(r.query.get("size")).toBe("thumb");
      expect(r.auth).toBe("Bearer tok");
    }
  });

  it("US-QS-32 SG-PHOTO-02 a plant without a photo keeps the drawn placeholder and asks for no picture (P-08)", async () => {
    URL.createObjectURL = vi.fn(() => "blob:own");
    const { requested } = server([
      { cards: [card("p1", true), card("p2", false), card("p3", true)], total: 3, next: null },
    ]);
    const { container } = show();
    await waitFor(() => expect(container.querySelectorAll("img")).toHaveLength(2));
    expect(placeholders(container)).toBe(1);
    expect(requested.some((r) => r.path.includes("/p2/"))).toBe(false);
  });

  it("US-QS-32 the cards are read page by page to the end, so a plant on a later page has its photo too", async () => {
    URL.createObjectURL = vi.fn(() => "blob:own");
    const { requested } = server([
      { cards: [card("p1", true)], total: 3, next: "c1" },
      { cards: [card("p2", false), card("p3", true)], total: 3, next: null },
    ]);
    const { container } = show();
    await waitFor(() => expect(container.querySelectorAll("img")).toHaveLength(2));
    const pages = requested.filter((r) => r.path === "/specimens/cards");
    expect(pages.map((r) => r.query.get("after"))).toEqual([null, "c1"]);
  });

  it("US-QS-32 P-10 when the read of the cards failed, the rows keep the placeholder and the switches work", async () => {
    const { requested } = server([], { cards: "fail" });
    const { container } = show();
    // Each plant has its share switch and, under it, its photo switch (US-SOZ-14).
    expect(await screen.findAllByRole("switch")).toHaveLength(6);
    await waitFor(() => expect(requested.some((r) => r.path === "/specimens/cards")).toBe(true));
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(placeholders(container)).toBe(3);
    expect(
      screen.getByRole("switch", { name: /Farn mit Freunden teilen/ }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      screen
        .getByRole("switch", { name: /Monstera mit Freunden teilen/ })
        .getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("US-QS-32 P-10 a picture that cannot be loaded keeps the placeholder", async () => {
    const { requested } = server([{ cards: [card("p1", true)], total: 1, next: null }], {
      photo: 404,
    });
    const { container } = show();
    await waitFor(() => expect(requested.some((r) => r.path.endsWith("/photo"))).toBe(true));
    await screen.findAllByRole("switch");
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(placeholders(container)).toBe(3);
  });
});
