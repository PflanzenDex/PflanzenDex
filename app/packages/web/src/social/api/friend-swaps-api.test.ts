import { describe, expect, it, vi } from "vitest";
import { loadOpenSwaps } from "./friend-swaps-api";

const friend = (id: string, name: string | null) => ({
  id,
  name,
  since: "2026-01-01",
  sharedSpecies: null,
});
const side = (extra: Record<string, unknown> = {}) => ({
  swapId: "s1",
  role: "giver",
  otherName: "Anna",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  status: "requested",
  ...extra,
});

/** A fake server for the two reads the loader makes. */
function server(
  friends: unknown[],
  swaps: { received?: unknown[]; sent?: unknown[] },
  refuse?: "friends" | "swaps",
) {
  return vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    if (refuse && path === `/${refuse}`)
      return new Response(JSON.stringify({ error: { code: "system.unexpected", text: "x" } }), {
        status: 500,
      });
    if (path === "/friends") return new Response(JSON.stringify({ friends }));
    return new Response(JSON.stringify({ received: [], sent: [], ...swaps }));
  });
}

describe("US-SOZ-03 US-QS-32 F-0261 the open swaps with one friend (the swaps an ended friendship cancels)", () => {
  it("US-SOZ-03 names the species of the requests and accepted swaps of both directions with that friend", async () => {
    const f = server([friend("f1", "Anna")], {
      received: [
        side({ swapId: "a" }),
        side({ swapId: "b", status: "accepted", speciesGerman: null }),
      ],
      sent: [side({ swapId: "c", role: "recipient", speciesGerman: null, speciesLatin: null })],
    });
    expect(await loadOpenSwaps("http://api", "tok", "f1", f)).toEqual({
      ok: true,
      value: [
        { scientific: "Aloe vera", german: "Echte Aloe" },
        { scientific: "Aloe vera", german: null },
        { scientific: null, german: null },
      ],
    });
  });

  it("US-SOZ-03 a finished swap and a swap with another friend are not named", async () => {
    const f = server([friend("f1", "Anna"), friend("f2", "Ben")], {
      received: [
        side({ swapId: "a", status: "handed_over" }),
        side({ swapId: "b", status: "declined" }),
        side({ swapId: "c", status: "canceled" }),
        side({ swapId: "d", status: "withdrawn" }),
        side({ swapId: "e", otherName: "Ben" }),
        side({ swapId: "g", otherName: null }),
      ],
    });
    expect(await loadOpenSwaps("http://api", "tok", "f1", f)).toEqual({ ok: true, value: [] });
  });

  it("US-SOZ-03 P-08 two friends with the same display name cannot be told apart: nothing is named", async () => {
    const f = server([friend("f1", "Anna"), friend("f2", "Anna")], { received: [side()] });
    expect(await loadOpenSwaps("http://api", "tok", "f1", f)).toEqual({ ok: true, value: [] });
  });

  it("US-SOZ-03 P-08 a friend without a name or one who is not in the list names nothing", async () => {
    const f = server([friend("f1", null)], { received: [side({ otherName: null })] });
    expect(await loadOpenSwaps("http://api", "tok", "f1", f)).toEqual({ ok: true, value: [] });
    expect(await loadOpenSwaps("http://api", "tok", "f9", f)).toEqual({ ok: true, value: [] });
  });

  it.each(["friends", "swaps"] as const)(
    "US-SOZ-03 P-10 a refused read of %s is returned as the refusal, not as an empty list",
    async (refuse) => {
      const f = server([friend("f1", "Anna")], { received: [side()] }, refuse);
      const r = await loadOpenSwaps("http://api", "tok", "f1", f);
      expect(r.ok).toBe(false);
    },
  );
});
