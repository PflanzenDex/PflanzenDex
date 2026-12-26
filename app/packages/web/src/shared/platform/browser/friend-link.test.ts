// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  detachFriendCode,
  forgetFriendCode,
  groupedFriendCode,
  keepFriendLink,
  keptFriendCode,
  setFriendCodeFieldUsed,
  startFriendLink,
  subscribeFriendCode,
  takeOpenRequest,
} from "./friend-link";
import { friendLinkFor } from "./friend-link.link";

const CODE = "ABCDEFGHJKMNPQRSTVWXYZ01";
const GROUPED = "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01";

/** Opens the page at an address, as a link would: the history entry carries the address with its fragment. */
const openAt = (address: string) => window.history.replaceState({ router: "state" }, "", address);

beforeEach(() => {
  window.sessionStorage.clear();
  forgetFriendCode();
  openAt("/");
});
afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  forgetFriendCode();
});

describe("US-SOZ-01 IL-2 the link carries the code only in the fragment", () => {
  it("US-SOZ-01 IL-2 the path and the query of the link hold no code, the fragment holds it once", () => {
    const link = new URL(friendLinkFor("https://pflanzendex.example", GROUPED));
    expect(link.origin).toBe("https://pflanzendex.example");
    expect(link.pathname).toBe("/friends");
    expect(link.search).toBe("");
    expect(link.hash).toBe(`#friend-code=${CODE}`);
    expect(link.href.split(CODE)).toHaveLength(2);
  });

  it("US-SOZ-01 IL-1 each code gives its own link, and the grouped and the plain code give the same one", () => {
    const other = "ZZZZ-YYYY-XXXX-WWWW-VVVV-TTTT";
    expect(friendLinkFor("https://x.example", other)).not.toBe(
      friendLinkFor("https://x.example", GROUPED),
    );
    expect(friendLinkFor("https://x.example", CODE)).toBe(
      friendLinkFor("https://x.example", GROUPED),
    );
  });

  it("US-SOZ-01 IL-1 the code is shown in groups of four, anything else stays as typed", () => {
    expect(groupedFriendCode(CODE)).toBe(GROUPED);
    expect(groupedFriendCode(GROUPED)).toBe(GROUPED);
    expect(groupedFriendCode("hello")).toBe("hello");
  });
});

describe("US-SOZ-01 IL-6 IL-9 opening a link takes the fragment off before any request", () => {
  it("US-SOZ-01 IL-6 the code is kept and the fragment leaves the address and the history entry; the entry keeps its state", () => {
    openAt(`/friends?sheet=add#friend-code=${CODE}`);
    const request = vi.spyOn(globalThis, "fetch");
    keepFriendLink();
    expect(keptFriendCode()).toBe(GROUPED);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname + window.location.search).toBe("/friends?sheet=add");
    expect(window.history.state).toEqual({ router: "state" });
    expect(request).not.toHaveBeenCalled();
  });

  it("US-SOZ-01 IL-9 the code is in no address of the page afterwards, and the address is replaced, not added", () => {
    const length = window.history.length;
    openAt(`/friends#friend-code=${CODE}`);
    const push = vi.spyOn(window.history, "pushState");
    keepFriendLink();
    expect(push).not.toHaveBeenCalled();
    expect(window.history.length).toBe(length);
    expect(window.location.href).not.toContain(CODE);
    expect(document.referrer).not.toContain(CODE);
  });

  it("US-SOZ-01 IL-6 a layer or any other fragment of the app is left alone, and nothing is kept", () => {
    openAt("/friends#main");
    keepFriendLink();
    expect(window.location.hash).toBe("#main");
    expect(keptFriendCode()).toBeNull();
  });

  it("US-SOZ-01 IL-12 a code that cannot be one is kept as it is, so the field shows its refusal instead of dropping it (P-10)", () => {
    openAt("/friends#friend-code=hello");
    keepFriendLink();
    expect(keptFriendCode()).toBe("hello");
    expect(window.location.hash).toBe("");
  });

  it("US-SOZ-01 IL-6 an empty code keeps nothing and still leaves no fragment behind", () => {
    openAt("/friends#friend-code=");
    keepFriendLink();
    expect(keptFriendCode()).toBeNull();
    expect(window.location.hash).toBe("");
  });

  it("US-SOZ-01 IL-6 the layer opens once per link: the request to open is taken once", () => {
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    expect(takeOpenRequest()).toBe(true);
    expect(takeOpenRequest()).toBe(false);
    expect(keptFriendCode()).toBe(GROUPED);
  });

  it("US-SOZ-01 IL-6 a link opened in the page that is open takes the fragment off too (hashchange)", () => {
    const stop = startFriendLink();
    openAt("/friends");
    window.location.hash = `friend-code=${CODE}`;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(keptFriendCode()).toBe(GROUPED);
    expect(window.location.hash).toBe("");
    stop();
  });
});

describe("US-SOZ-01 IL-7 IL-8 the kept code lives in this browser session only and goes", () => {
  it("US-SOZ-01 IL-7 the code is kept for the session of the tab, so a sign-in round trip finds it; a new page load reads it again", async () => {
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    expect(window.sessionStorage.length).toBe(1);
    expect(window.localStorage.length).toBe(0);
    // The sign-in leaves the page and returns to it: a new page load has no memory of its own, only the session storage.
    vi.resetModules();
    const reloaded = await import("./friend-link");
    expect(reloaded.keptFriendCode()).toBe(GROUPED);
    expect(reloaded.takeOpenRequest()).toBe(true);
    reloaded.forgetFriendCode();
  });

  it("US-SOZ-01 IL-8 forgetting deletes the kept code from the memory and the session storage", () => {
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    forgetFriendCode();
    expect(keptFriendCode()).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
    expect(takeOpenRequest()).toBe(false);
  });

  it("US-SOZ-01 IL-8 a storage that refuses (private mode) still keeps the code in memory for this page", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    expect(keptFriendCode()).toBe(GROUPED);
  });

  it("US-SOZ-01 IL-8 listeners hear a kept and a forgotten code, and not any more once they leave", () => {
    const heard = vi.fn();
    const stop = subscribeFriendCode(heard);
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    forgetFriendCode();
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("US-SOZ-01 IL-8 the code is never sent anywhere by the store: no request, no log", () => {
    const request = vi.spyOn(globalThis, "fetch");
    const lines: string[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const)
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    forgetFriendCode();
    expect(request).not.toHaveBeenCalled();
    expect(lines.join("\n")).not.toContain(CODE);
  });
});

describe("US-SOZ-01 IL-6 a link never overwrites a field that holds text", () => {
  afterEach(() => setFriendCodeFieldUsed(false));

  it("US-SOZ-01 IL-6 while the field holds text, a later link is ignored: nothing kept, the fragment still leaves the address", () => {
    setFriendCodeFieldUsed(true);
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    expect(keptFriendCode()).toBeNull();
    expect(window.location.hash).toBe("");
    expect(takeOpenRequest()).toBe(false);
  });

  it("US-SOZ-01 IL-6 when the field is empty again, the next link is kept", () => {
    setFriendCodeFieldUsed(true);
    setFriendCodeFieldUsed(false);
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    expect(keptFriendCode()).toBe(GROUPED);
  });
});

describe("US-SOZ-01 IL-8 a sign-out that fails gives the kept code back", () => {
  it("US-SOZ-01 IL-8 detaching takes the code away for the sign-out; restoring puts it back with its request to open", () => {
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    const restore = detachFriendCode();
    expect(keptFriendCode()).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
    restore();
    expect(keptFriendCode()).toBe(GROUPED);
    expect(takeOpenRequest()).toBe(true);
  });

  it("US-SOZ-01 IL-8 nothing kept: nothing comes back; a newer link is not replaced by the old one", () => {
    detachFriendCode()();
    expect(keptFriendCode()).toBeNull();
    openAt(`/friends#friend-code=${CODE}`);
    keepFriendLink();
    const restore = detachFriendCode();
    openAt("/friends#friend-code=ZZZZYYYYXXXXWWWWVVVVTTTT");
    keepFriendLink();
    restore();
    expect(keptFriendCode()).toBe("ZZZZ-YYYY-XXXX-WWWW-VVVV-TTTT");
  });
});
