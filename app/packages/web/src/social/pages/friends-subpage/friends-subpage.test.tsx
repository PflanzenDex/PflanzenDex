// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import { FriendsSubPage } from "./friends-subpage";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

/** A page below Freunde at its address: its title, the way back, and the content once the friends have loaded. */
const view = () => (
  <MemoryRouter initialEntries={["/friends/news"]}>
    <FriendsSubPage
      title="Neu bei Freunden"
      headingId="friends-news-title"
      api="http://api"
      token={token}
    >
      {() => <p>Inhalt der Seite</p>}
    </FriendsSubPage>
  </MemoryRouter>
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 a page below Freunde is one frame: title, way back and its data under it", () => {
  it("US-QS-32 SG-STATE-02 while the friends load, the page keeps its title and way back and shows one loading status, nothing before the delay", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    await expectOneLoadingStatus(view(), "Seite wird geladen …");
    expect(screen.getByRole("heading", { level: 1, name: "Neu bei Freunden" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
    expect(screen.queryByText("Inhalt der Seite")).toBeNull();
  });

  it("US-QS-32 P-10 a failed load of the friends says so with 'Erneut versuchen', and the way back stays", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response(500, {})),
    );
    render(view());
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
    expect(screen.queryByText("Inhalt der Seite")).toBeNull();
  });
});
