// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShortcutOverview } from "@/shared/platform/device/keyboard/shortcut-overview/shortcut-overview";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { REDUCED_STAMP_MS } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import { offlineReason } from "@/shared/ui/button.network-gate";
import {
  API,
  cardsNamed,
  stackServer,
  token,
  type ServerOverrides,
} from "../stack/stack-server.test-helpers";
import { DeckView } from "./deck-view";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const view = <DeckView api={API} token={token} />;

async function open(count = 3, over: ServerOverrides = {}) {
  const server = stackServer(cardsNamed(count), over);
  const rendered = render(view);
  await screen.findByRole("heading", { name: "Art 01" });
  return { server, rendered };
}

const front = (name = "Art 01") => screen.getByRole("heading", { name });
const next = (name: string) => screen.findByRole("heading", { name });
const key = (target: Element, k: string) => fireEvent.keyDown(target, { key: k });
/** A key that fired decides after the stamp of REDUCED_STAMP_MS; the test setup reduces motion. */
const pastTheStamp = () =>
  act(() => new Promise((done) => setTimeout(done, REDUCED_STAMP_MS + 100)));

describe("US-ENT-10 the stack hides the cards below the top card", () => {
  it("US-ENT-10 two cards lie below the top card, hidden from assistive technology", async () => {
    const { rendered } = await open(4);
    const below = rendered.container.querySelectorAll<HTMLElement>("[data-level]");
    expect(below).toHaveLength(2);
    for (const level of below) {
      expect(level.getAttribute("aria-hidden")).toBe("true");
      expect(level.hasAttribute("inert")).toBe(true);
    }
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("US-ENT-10 the buttons No, Later, Yes stay as tap targets of at least 44 px", async () => {
    await open();
    for (const name of ["Kein Interesse", "Später", "Wünschen"])
      expect(screen.getByRole("button", { name }).className).toContain("min-h-[44px]");
  });
});

describe("US-ENT-10 the arrow keys and Backspace decide while the stack has the focus", () => {
  it("US-ENT-10 right is Yes, written through discover.decide, and the next card comes up", async () => {
    const { server } = await open();
    key(front(), "ArrowRight");
    await next("Art 02");
    await waitFor(() => expect(server.posts).toHaveLength(1));
    expect(server.posts[0]).toMatchObject({ species: "Art 01", decision: "yes" });
  });

  it("US-ENT-10 left is No on a button of the stack", async () => {
    const { server } = await open();
    key(screen.getByRole("button", { name: "Wünschen" }), "ArrowLeft");
    await next("Art 02");
    await waitFor(() => expect(server.posts).toHaveLength(1));
    expect(server.posts[0]).toMatchObject({ species: "Art 01", decision: "no" });
  });

  it("US-ENT-10 · US-ENT-12 up and down are Later, written to the account", async () => {
    const { server } = await open();
    key(front(), "ArrowUp");
    await next("Art 02");
    key(front("Art 02"), "ArrowDown");
    await next("Art 03");
    await waitFor(() => expect(server.posts).toHaveLength(2));
    expect(server.posts.map((p) => p.decision)).toEqual(["later", "later"]);
  });

  it("US-ENT-10 Backspace is Rückgängig where the button is offered, through discover.undo", async () => {
    const { server } = await open();
    key(front(), "Backspace");
    expect(server.undos).toEqual([]);
    key(front(), "ArrowRight");
    await screen.findByRole("button", { name: "Rückgängig" });
    key(front("Art 02"), "Backspace");
    await next("Art 01");
    await waitFor(() => expect(server.undos).toEqual(["Art 01"]));
  });

  it("US-ENT-10 · US-ENT-12 after a Später there is nothing for Backspace to take back", async () => {
    const { server } = await open();
    key(front(), "ArrowUp");
    await next("Art 02");
    key(front("Art 02"), "Backspace");
    await pastTheStamp();
    expect(server.undos).toEqual([]);
    expect(front("Art 02")).toBeTruthy();
  });

  it("US-ENT-10 Backspace takes the last decision back where no card is left too", async () => {
    const { server } = await open(1);
    key(front(), "ArrowLeft");
    const empty = await screen.findByRole("heading", { name: /Keine neuen Vorschläge/ });
    key(empty, "Backspace");
    await next("Art 01");
    await waitFor(() => expect(server.undos).toEqual(["Art 01"]));
  });

  it("US-ENT-10 the keys never act in a text field, with a modifier or outside the stack", async () => {
    const { server } = await open();
    const field = document.createElement("input");
    front().closest("article")?.appendChild(field);
    key(field, "ArrowRight");
    fireEvent.keyDown(front(), { key: "ArrowRight", altKey: true });
    key(document.body, "ArrowRight");
    await pastTheStamp();
    expect(server.posts).toEqual([]);
    expect(front()).toBeTruthy();
  });

  it("US-QS-30 · US-ENT-12 offline no arrow key decides, 'Später' included, and the reason is told", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const server = stackServer(cardsNamed(3));
    const { container } = render(<AnnouncerProvider>{view}</AnnouncerProvider>);
    await screen.findByRole("heading", { name: "Art 01" });
    const region = () => container.querySelector("[aria-live='polite'].sr-only")?.textContent;
    for (const k of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"]) key(front(), k);
    // The same text twice in a row gets a trailing no-break space in the live region.
    await waitFor(() => expect(region()?.trim()).toBe(offlineReason));
    await pastTheStamp();
    expect(server.posts).toEqual([]);
    expect(front()).toBeTruthy();
  });
});

describe("US-ENT-10 the keys of the stack are listed in the shortcut overview of the view", () => {
  it("US-QS-11 the overview lists the stack keys in their own section while the stack is shown", async () => {
    const { rendered } = await open();
    render(<ShortcutOverview open onOpenChange={() => undefined} rows={[]} off={false} />);
    expect(await screen.findByRole("heading", { name: "In dieser Ansicht" })).toBeTruthy();
    for (const keys of ["Pfeil rechts", "Pfeil links", "Pfeil hoch oder runter", "Rücktaste"])
      expect(screen.getByText(keys)).toBeTruthy();
    rendered.unmount();
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "In dieser Ansicht" })).toBeNull(),
    );
  });
});

describe("US-ENT-10 a screen reader hears the result of each decision", () => {
  it("US-ENT-10 Wünschen and Rückgängig are told in the polite live region of the app (US-QS-10)", async () => {
    stackServer(cardsNamed(3));
    const { container } = render(<AnnouncerProvider>{view}</AnnouncerProvider>);
    await screen.findByRole("heading", { name: "Art 01" });
    const region = () => container.querySelector("[aria-live='polite'].sr-only")?.textContent;
    key(front(), "ArrowRight");
    await waitFor(() => expect(region()).toBe("Art 01 auf der Wunschliste"));
    key(await next("Art 02"), "Backspace");
    await waitFor(() => expect(region()).toBe("Rückgängig: die Karte liegt wieder oben."));
  });
});

describe("US-ENT-10 Rückgängig brings the card back from the side it left", () => {
  it("US-ENT-10 after a Kein Interesse the card taken back comes in from the left", async () => {
    const before = window.matchMedia;
    await open();
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      key(front(), "ArrowLeft");
      await screen.findByRole("button", { name: "Rückgängig" });
      key(front("Art 02"), "Backspace");
      const back = await next("Art 01");
      const layer = back.closest("article")?.parentElement as HTMLElement;
      expect(parseFloat(layer.style.getPropertyValue("--swipe-x"))).toBeLessThan(0);
    } finally {
      window.matchMedia = before;
    }
  });
});
