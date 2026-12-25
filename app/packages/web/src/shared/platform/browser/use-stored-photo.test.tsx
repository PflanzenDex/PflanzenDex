// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tabAccount } from "../../data/api";
import {
  clearPhotoCache,
  forgetPhotos,
  useStoredPhoto,
  type PhotoAccess,
} from "./use-stored-photo";
import { expectStoredPhotos, setStoredPhotos, type PhotoCopies } from "./use-stored-photo.copies";

const access: PhotoAccess = { api: "http://api", token: async () => "tok" };
const MB = 1024 * 1024;

let fetched: string[];
let created: number;
let revoked: string[];

/** A picture of `size` bytes; the bytes themselves do not matter here, only their count (the cache bound). */
const picture = (size = 10) => ({ size, type: "image/webp" }) as unknown as Blob;

beforeEach(() => {
  fetched = [];
  created = 0;
  revoked = [];
  // Responses come with the blob attached, so the size of each picture can be chosen per test.
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      fetched.push(String(url));
      return { ok: true, status: 200, blob: async () => picture() } as unknown as Response;
    }),
  );
  URL.createObjectURL = vi.fn(() => `blob:${++created}`);
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url);
  });
});

afterEach(() => {
  cleanup();
  clearPhotoCache();
  vi.unstubAllGlobals();
});

const path = (n: number) => `/specimens/s1/measurements/m${n}/photo`;

describe("NFR-12 the photo request in the size asked", () => {
  it("NFR-12 asks the thumbnail with size=thumb and the stored copy without it", async () => {
    const small = renderHook(() => useStoredPhoto(access, path(1), { size: "thumb" }));
    await waitFor(() => expect(typeof small.result.current).toBe("string"));
    const full = renderHook(() => useStoredPhoto(access, path(2)));
    await waitFor(() => expect(typeof full.result.current).toBe("string"));
    expect(fetched).toEqual([
      "http://api/specimens/s1/measurements/m1/photo?size=thumb",
      "http://api/specimens/s1/measurements/m2/photo",
    ]);
  });

  it("NFR-12 sends nothing while the picture is held back, and loads when it is let in", async () => {
    const { result, rerender } = renderHook(
      ({ enabled }) => useStoredPhoto(access, path(3), { size: "thumb", enabled }),
      { initialProps: { enabled: false } },
    );
    await act(async () => undefined);
    expect(fetched).toEqual([]);
    expect(result.current).toBeNull();
    rerender({ enabled: true });
    await waitFor(() => expect(typeof result.current).toBe("string"));
    expect(fetched).toEqual(["http://api/specimens/s1/measurements/m3/photo?size=thumb"]);
  });

  it("NFR-12 a picture that is cached by its request is fetched once, not again on every mount", async () => {
    const first = renderHook(() => useStoredPhoto(access, path(4), { size: "thumb" }));
    await waitFor(() => expect(typeof first.result.current).toBe("string"));
    const url = first.result.current;
    first.unmount();
    const again = renderHook(() => useStoredPhoto(access, path(4), { size: "thumb" }));
    await waitFor(() => expect(again.result.current).toBe(url));
    expect(fetched).toHaveLength(1);
  });

  it("NFR-12 the thumbnail and the stored copy are cached apart, since they are different requests", async () => {
    const small = renderHook(() => useStoredPhoto(access, path(5), { size: "thumb" }));
    await waitFor(() => expect(typeof small.result.current).toBe("string"));
    const full = renderHook(() => useStoredPhoto(access, path(5)));
    await waitFor(() => expect(typeof full.result.current).toBe("string"));
    expect(fetched).toHaveLength(2);
    expect(small.result.current).not.toBe(full.result.current);
  });

  it("NFR-12 forgetting the pictures of one specimen fetches them again on the next mount; other specimens stay cached", async () => {
    const mine = "/specimens/s1/measurements/m1/photo";
    const other = "/specimens/s2/measurements/m2/photo";
    const show = async (path: string, size?: "thumb") => {
      const view = renderHook(() => useStoredPhoto(access, path, size ? { size } : {}));
      await waitFor(() => expect(view.result.current).not.toBeNull());
      view.unmount();
    };
    await show(mine);
    await show(mine, "thumb");
    await show(other);
    expect(fetched).toHaveLength(3);
    forgetPhotos(access.api, "/specimens/s1/");
    await show(mine);
    await show(mine, "thumb");
    await show(other);
    expect(fetched).toEqual([
      `http://api${mine}`,
      `http://api${mine}?size=thumb`,
      `http://api${other}`,
      `http://api${mine}`,
      `http://api${mine}?size=thumb`,
    ]);
  });

  it("NFR-12 US-WAC-06 a versioned address keeps its query and takes the size after it", async () => {
    const versioned = renderHook(() =>
      useStoredPhoto(access, `${path(7)}?v=abc`, { size: "thumb" }),
    );
    await waitFor(() => expect(typeof versioned.result.current).toBe("string"));
    expect(fetched).toEqual(["http://api/specimens/s1/measurements/m7/photo?v=abc&size=thumb"]);
  });

  it("NFR-12 US-WAC-06 a replaced photo has a new version, so it is requested anew and the old picture is not reused", async () => {
    const before = renderHook(() => useStoredPhoto(access, `${path(8)}?v=old`));
    await waitFor(() => expect(typeof before.result.current).toBe("string"));
    before.unmount();
    const after = renderHook(() => useStoredPhoto(access, `${path(8)}?v=new`));
    await waitFor(() => expect(typeof after.result.current).toBe("string"));
    expect(fetched).toEqual([
      "http://api/specimens/s1/measurements/m8/photo?v=old",
      "http://api/specimens/s1/measurements/m8/photo?v=new",
    ]);
    expect(after.result.current).not.toBe(before.result.current);
  });

  it("NFR-12 a failed request is not kept: the next mount asks again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        fetched.push(String(url));
        return new Response(
          JSON.stringify({ error: { code: "measurement.photo_not_found", text: "x" } }),
          {
            status: 404,
          },
        );
      }),
    );
    const first = renderHook(() => useStoredPhoto(access, path(6), { size: "thumb" }));
    await waitFor(() =>
      expect(first.result.current).toMatchObject({ code: "measurement.photo_not_found" }),
    );
    first.unmount();
    const again = renderHook(() => useStoredPhoto(access, path(6), { size: "thumb" }));
    await waitFor(() =>
      expect(again.result.current).toMatchObject({ code: "measurement.photo_not_found" }),
    );
    expect(fetched).toHaveLength(2);
  });
});

describe("NFR-12 the blob cache is bounded and never revokes a picture that is shown", () => {
  it("NFR-12 an object URL is revoked when the cache forgets the picture and nothing shows it", async () => {
    const old = renderHook(() => useStoredPhoto(access, path(100), { size: "thumb" }));
    await waitFor(() => expect(typeof old.result.current).toBe("string"));
    const oldUrl = old.result.current as string;
    old.unmount();
    const others = Array.from({ length: 200 }, (_, i) =>
      renderHook(() => useStoredPhoto(access, path(200 + i), { size: "thumb" })),
    );
    await waitFor(() =>
      expect(others.every((h) => typeof h.result.current === "string")).toBe(true),
    );
    expect(revoked).toEqual([oldUrl]);
  });

  it("NFR-12 a picture that is still shown is not revoked when the cache forgets it, only when it leaves the screen", async () => {
    const shown = renderHook(() => useStoredPhoto(access, path(300), { size: "thumb" }));
    await waitFor(() => expect(typeof shown.result.current).toBe("string"));
    const shownUrl = shown.result.current as string;
    const others = Array.from({ length: 200 }, (_, i) =>
      renderHook(() => useStoredPhoto(access, path(400 + i), { size: "thumb" })),
    );
    await waitFor(() =>
      expect(others.every((h) => typeof h.result.current === "string")).toBe(true),
    );
    expect(revoked).not.toContain(shownUrl);
    expect(shown.result.current).toBe(shownUrl);
    shown.unmount();
    expect(revoked).toContain(shownUrl);
  });

  it("NFR-12 the cache also stays under a byte budget, so big pictures cannot pile up", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        fetched.push(String(url));
        return { ok: true, status: 200, blob: async () => picture(20 * MB) } as unknown as Response;
      }),
    );
    const first = renderHook(() => useStoredPhoto(access, path(500)));
    await waitFor(() => expect(typeof first.result.current).toBe("string"));
    const firstUrl = first.result.current as string;
    first.unmount();
    const second = renderHook(() => useStoredPhoto(access, path(501)));
    await waitFor(() => expect(typeof second.result.current).toBe("string"));
    expect(revoked).toEqual([firstUrl]);
  });

  it("NFR-12 clearing the cache (sign-out) revokes what nobody shows and keeps what is still on screen", async () => {
    const shown = renderHook(() => useStoredPhoto(access, path(600), { size: "thumb" }));
    await waitFor(() => expect(typeof shown.result.current).toBe("string"));
    const hidden = renderHook(() => useStoredPhoto(access, path(601), { size: "thumb" }));
    await waitFor(() => expect(typeof hidden.result.current).toBe("string"));
    hidden.unmount();
    const hiddenUrl = hidden.result.current as string;
    clearPhotoCache();
    expect(revoked).toEqual([hiddenUrl]);
    expect(revoked).not.toContain(shown.result.current);
  });
});

describe("US-QS-07 a stale tab downloads no photo under the account of another tab (P-04, P-05)", () => {
  const USER_KEY = "oidc.user:http://localhost:18081/realms/pflanzendex:pflanzendex-web";
  const signInAs = (sub: string) =>
    window.localStorage.setItem(
      USER_KEY,
      JSON.stringify({ access_token: `token-of-${sub}`, profile: { sub } }),
    );

  afterEach(() => {
    tabAccount.sub = undefined;
    window.localStorage.clear();
  });

  it("US-QS-07 the tab loaded A, the device is signed in as B: nothing is fetched and the photo is an error with the code", async () => {
    tabAccount.sub = "A";
    signInAs("B");
    const { result } = renderHook(() => useStoredPhoto(access, path(700)));
    await waitFor(() =>
      expect(result.current).toMatchObject({ code: "access.account_in_other_tab" }),
    );
    expect(fetched).toEqual([]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("US-QS-07 a refused photo is not kept: once the account is the tab's own again, the next view fetches it", async () => {
    tabAccount.sub = "A";
    signInAs("B");
    const refused = renderHook(() => useStoredPhoto(access, path(701)));
    await waitFor(() =>
      expect(refused.result.current).toMatchObject({ code: "access.account_in_other_tab" }),
    );
    refused.unmount();
    signInAs("A");
    const again = renderHook(() => useStoredPhoto(access, path(701)));
    await waitFor(() => expect(typeof again.result.current).toBe("string"));
    expect(fetched).toEqual(["http://api/specimens/s1/measurements/m701/photo"]);
  });

  it("US-QS-07 the account changes while the token is read (a renewal): the check follows the token, so nothing is fetched", async () => {
    tabAccount.sub = "A";
    signInAs("A");
    const renewing: PhotoAccess = {
      api: "http://api",
      token: async () => {
        signInAs("B");
        return "token-of-B";
      },
    };
    const { result } = renderHook(() => useStoredPhoto(renewing, path(703)));
    await waitFor(() =>
      expect(result.current).toMatchObject({ code: "access.account_in_other_tab" }),
    );
    expect(fetched).toEqual([]);
  });

  it("US-QS-07 the device still signed in as the tab's account A: the photo is fetched", async () => {
    tabAccount.sub = "A";
    signInAs("A");
    const { result } = renderHook(() => useStoredPhoto(access, path(702)));
    await waitFor(() => expect(typeof result.current).toBe("string"));
    expect(fetched).toHaveLength(1);
  });
});

describe("US-QS-30 the small pictures on the device: a thumb is kept and shown when the server cannot be reached", () => {
  const USER_KEY = "oidc.user:http://localhost:18081/realms/pflanzendex:pflanzendex-web";
  const signInAs = (sub: string) =>
    window.localStorage.setItem(
      USER_KEY,
      JSON.stringify({ access_token: `token-of-${sub}`, profile: { sub } }),
    );
  const unreachable = () =>
    vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });

  /** The copies of one reader: what it holds, what was asked of it, and whether it still holds the account. */
  function copiesFor(initial: Record<string, Blob> = {}) {
    const kept = new Map<string, Blob>(Object.entries(initial));
    const asked = { read: [] as string[], keep: [] as string[], forget: [] as string[] };
    let holding = true;
    const copies: PhotoCopies = {
      holds: () => holding,
      read: async (p) => {
        asked.read.push(p);
        return holding ? kept.get(p) : undefined;
      },
      keep: async (p, blob) => {
        if (!holding) return;
        asked.keep.push(p);
        kept.set(p, blob);
      },
      forget: async (prefix) => {
        asked.forget.push(prefix);
        for (const p of [...kept.keys()]) if (p.startsWith(prefix)) kept.delete(p);
      },
    };
    return { kept, asked, copies, stop: () => (holding = false) };
  }
  const slotWith = (copies: PhotoCopies | undefined) => setStoredPhotos({ begin: () => copies });

  afterEach(() => {
    setStoredPhotos(undefined);
    expectStoredPhotos(Promise.resolve());
    tabAccount.sub = undefined;
    window.localStorage.clear();
  });

  /** The lazy stored code is still loading until the test calls `done()`, as in the browser after the first render. */
  const loadingUntilDone = () => {
    let done: () => void = () => undefined;
    expectStoredPhotos(new Promise<void>((resolve) => (done = () => resolve())));
    return done;
  };

  it("US-QS-30 a thumb that loads is kept under its path; a full picture is not", async () => {
    const { copies, kept, asked } = copiesFor();
    slotWith(copies);
    const thumb = renderHook(() => useStoredPhoto(access, path(710), { size: "thumb" }));
    await waitFor(() => expect(typeof thumb.result.current).toBe("string"));
    const full = renderHook(() => useStoredPhoto(access, path(711)));
    await waitFor(() => expect(typeof full.result.current).toBe("string"));
    expect(asked.keep).toEqual([path(710)]);
    expect([...kept.keys()]).toEqual([path(710)]);
  });

  it("US-QS-30 a kept thumb is shown when the server cannot be reached, read by its path", async () => {
    const { copies, asked } = copiesFor({ [path(712)]: picture(20) });
    slotWith(copies);
    vi.stubGlobal("fetch", unreachable());
    const { result } = renderHook(() => useStoredPhoto(access, path(712), { size: "thumb" }));
    await waitFor(() => expect(typeof result.current).toBe("string"));
    expect(asked.read).toEqual([path(712)]);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("US-QS-30 a full picture the server cannot reach shows the kept thumb of its path, and is not kept in memory under its address", async () => {
    const { copies } = copiesFor({ [path(713)]: picture(20) });
    slotWith(copies);
    const fetchFn = unreachable();
    vi.stubGlobal("fetch", fetchFn);
    const first = renderHook(() => useStoredPhoto(access, path(713)));
    await waitFor(() => expect(typeof first.result.current).toBe("string"));
    first.unmount();
    const again = renderHook(() => useStoredPhoto(access, path(713)));
    await waitFor(() => expect(typeof again.result.current).toBe("string"));
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("US-QS-30 nothing kept and an unreachable server: the photo fails with the error it had before", async () => {
    const { copies } = copiesFor();
    slotWith(copies);
    vi.stubGlobal("fetch", unreachable());
    const { result } = renderHook(() => useStoredPhoto(access, path(714), { size: "thumb" }));
    await waitFor(() => expect(result.current).toMatchObject({ code: "network.not_reachable" }));
  });

  it("US-QS-30 without a device copy (no slot, or no reader) an unreachable photo fails as before", async () => {
    vi.stubGlobal("fetch", unreachable());
    const none = renderHook(() => useStoredPhoto(access, path(715), { size: "thumb" }));
    await waitFor(() =>
      expect(none.result.current).toMatchObject({ code: "network.not_reachable" }),
    );
    slotWith(undefined);
    const signedOut = renderHook(() => useStoredPhoto(access, path(716), { size: "thumb" }));
    await waitFor(() =>
      expect(signedOut.result.current).toMatchObject({ code: "network.not_reachable" }),
    );
  });

  it("US-QS-30 a picture asked before the lazy stored code has loaded shows its kept thumb when the server cannot be reached", async () => {
    const { copies } = copiesFor({ [path(719)]: picture(20) });
    const done = loadingUntilDone();
    vi.stubGlobal("fetch", unreachable());
    const { result } = renderHook(() => useStoredPhoto(access, path(719), { size: "thumb" }));
    // The request reaches the copies while the lazy code is still loading: the slot is empty then.
    await new Promise((resolve) => setTimeout(resolve, 0));
    slotWith(copies);
    done();
    await waitFor(() => expect(typeof result.current).toBe("string"));
  });

  it("US-QS-30 a thumb asked before the lazy stored code has loaded is kept once it arrives", async () => {
    const { copies, asked } = copiesFor();
    const done = loadingUntilDone();
    const { result } = renderHook(() => useStoredPhoto(access, path(720), { size: "thumb" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    slotWith(copies);
    done();
    await waitFor(() => expect(typeof result.current).toBe("string"));
    expect(asked.keep).toEqual([path(720)]);
  });

  it("US-QS-30 a failed load of the lazy stored code leaves no copies: an unreachable photo fails as before", async () => {
    expectStoredPhotos(Promise.reject(new Error("the chunk did not load")));
    vi.stubGlobal("fetch", unreachable());
    const { result } = renderHook(() => useStoredPhoto(access, path(721), { size: "thumb" }));
    await waitFor(() => expect(result.current).toMatchObject({ code: "network.not_reachable" }));
  });

  it("US-QS-30 a 404 removes the kept copy of the picture", async () => {
    const { copies, kept, asked } = copiesFor({ [path(717)]: picture(20) });
    slotWith(copies);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        async () =>
          ({
            ok: false,
            status: 404,
            json: async () => ({
              error: { code: "measurement.photo_not_found", text: "gone" },
            }),
          }) as unknown as Response,
      ),
    );
    const { result } = renderHook(() => useStoredPhoto(access, path(717), { size: "thumb" }));
    await waitFor(() =>
      expect(result.current).toMatchObject({ code: "measurement.photo_not_found" }),
    );
    expect(asked.forget).toEqual([path(717)]);
    expect(kept.has(path(717))).toBe(false);
  });

  it("US-QS-30 forgetPhotos removes the kept copies under the path as well", async () => {
    const { copies, kept, asked } = copiesFor({ [path(718)]: picture(20) });
    slotWith(copies);
    forgetPhotos(access.api, "/specimens/s1/measurements/m718/");
    await waitFor(() => expect(kept.size).toBe(0));
    expect(asked.forget).toEqual(["/specimens/s1/measurements/m718/"]);
  });

  it("US-QS-30 a picture that arrives after sign-out is neither kept nor shown", async () => {
    const { copies, kept } = copiesFor();
    slotWith(copies);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        copies.holds = () => false;
        return { ok: true, status: 200, blob: async () => picture() } as unknown as Response;
      }),
    );
    const { result } = renderHook(() => useStoredPhoto(access, path(719), { size: "thumb" }));
    await waitFor(() => expect(result.current).toMatchObject({ code: "network.not_reachable" }));
    expect(kept.size).toBe(0);
  });

  it("US-QS-30 a picture that arrives after the account changed is neither kept nor shown", async () => {
    tabAccount.sub = "A";
    signInAs("A");
    const { copies, kept } = copiesFor();
    slotWith(copies);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        signInAs("B");
        return { ok: true, status: 200, blob: async () => picture() } as unknown as Response;
      }),
    );
    const { result } = renderHook(() => useStoredPhoto(access, path(720), { size: "thumb" }));
    await waitFor(() =>
      expect(result.current).toMatchObject({ code: "access.account_in_other_tab" }),
    );
    expect(kept.size).toBe(0);
  });
});
