import { afterEach, describe, expect, it, vi } from "vitest";
import { createFriendCode, setSpecimenPhotos } from "./friends-api";

describe("US-SOZ-14 SP-2 the photo switch client", () => {
  it("US-SOZ-14 SP-2 sends the photo choice alone to the photo route, with the key of its action", async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ share: "friends", photos: true })));
    const r = await setSpecimenPhotos(
      "http://api",
      "tok",
      { specimenId: "s1", photos: true },
      { fetchFn: f, key: "k1" },
    );
    expect(r).toEqual({ ok: true, value: { share: "friends", photos: true } });
    const [url, init] = f.mock.calls[0] ?? [];
    expect(url).toBe("http://api/sharing/specimens/s1/photos");
    expect(init).toMatchObject({ method: "PUT", body: JSON.stringify({ photos: true }) });
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBe("k1");
  });

  it("US-SOZ-14 SP-2 a plant that is not shared any more is refused with its stable code and text", async () => {
    const error = {
      code: "sharing.not_shared",
      text: "Du hast diese Pflanze inzwischen zurückgezogen. Sie und ihr Foto bleiben privat.",
    };
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ error }), { status: 409 }));
    expect(
      await setSpecimenPhotos(
        "http://api",
        "tok",
        { specimenId: "s1", photos: false },
        { fetchFn: f, key: "k2" },
      ),
    ).toEqual({ ok: false, error });
  });
});

describe("US-QS-30 a friend code is only made with a connection", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("US-QS-30 offline, the creation is refused at once and never handed to the buffer", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const fetchFn = vi.fn<typeof fetch>();
    const buffer = vi.fn();
    const r = await createFriendCode("http://api", "tok", { fetchFn, key: "k1", buffer });
    expect(r.ok).toBe(false);
    expect(buffer).not.toHaveBeenCalled();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
