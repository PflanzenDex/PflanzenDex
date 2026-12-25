// @vitest-environment jsdom
// US-QS-30: the signed-in frame takes up what waits on the device: it sends it once, with its key and a fresh token, reloads
// what it shows, and names what still waits or was refused.
import { cleanup, screen } from "@testing-library/react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import { OutboxSlot } from "./outbox-slot";

const USER = "oidc.user:http://localhost:18081/realms/pflanzendex:pflanzendex-web";
const ENTRY = "pflanzendex.outbox:A:k1";
const online = (value: boolean) =>
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
const realFetch = globalThis.fetch;

/** An entry an earlier page of the app left behind. */
const leave = (extra: object = {}) =>
  localStorage.setItem(
    ENTRY,
    JSON.stringify({
      v: 1,
      at: Date.now(),
      request: { method: "POST", url: "http://api/watering", body: {}, key: "k1" },
      label: "Gießen bei Monstera.",
      ...extra,
    }),
  );

function show(token: () => Promise<string | undefined> = async () => "fresh-token") {
  const client = new QueryClient();
  const invalidated = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <AnnouncerProvider>
        <OutboxSlot token={token} />
      </AnnouncerProvider>
    </QueryClientProvider>,
  );
  return invalidated;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(USER, JSON.stringify({ access_token: "old", profile: { sub: "A" } }));
});
afterEach(async () => {
  cleanup();
  globalThis.fetch = realFetch;
  online(true);
  await drainOutbox();
});

describe("US-QS-30: the signed-in frame delivers what waits", () => {
  it("sends a waiting entry with its key and a fresh token, then reloads what is shown", async () => {
    online(true);
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    globalThis.fetch = fetch;
    leave();
    const invalidated = show();
    await vi.waitFor(() => expect(localStorage.getItem(ENTRY)).toBeNull());
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "http://api/watering",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer fresh-token",
          "Idempotency-Key": "k1",
        }),
      }),
    );
    expect(invalidated).toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(screen.getByText(/Nachträglich gesendet: Gießen bei Monstera\./)).toBeTruthy(),
    );
  });

  it("names what waits while there is no network", async () => {
    online(false);
    leave();
    show();
    await vi.waitFor(() => expect(screen.getByText(/Du bist offline\./)).toBeTruthy());
    expect(screen.getByText(/Gießen bei Monstera/)).toBeTruthy();
  });

  it("shows a refused entry until the keeper dismisses it", async () => {
    online(true);
    leave({ refused: "access.denied" });
    show();
    await vi.waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Monstera"));
  });
});
