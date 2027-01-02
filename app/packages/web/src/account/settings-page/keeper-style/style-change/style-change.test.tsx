// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import { KeeperStyleSection } from "../keeper-style";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

type Call = { body: Record<string, unknown>; key: string | undefined };

/**
 * A style API that remembers what it did: the switch to many opens the locked functions and names them, the undo locks
 * those again and stores few, as the real routes do (US-ONB-03, F-0313). `undo` can be replaced by a refusal.
 */
function fakeServer(options: {
  style: "few" | "many";
  locked: string[];
  undo?: () => Promise<Response>;
}) {
  const state = { style: options.style, locked: [...options.locked], open: ["wishlist"] };
  const puts: Call[] = [];
  const undos: Call[] = [];
  let unlockReads = 0;
  const call = (init: RequestInit | undefined): Call => ({
    body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    key: (init?.headers as Record<string, string>)["Idempotency-Key"],
  });
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/onboarding/unlocks") {
        unlockReads += 1;
        return response(200, {
          functions: [
            ...state.open.map((id) => ({ id, state: "open" })),
            ...state.locked.map((id) => ({ id, state: "locked" })),
          ],
        });
      }
      if (path === "/onboarding/style/undo") {
        const c = call(init);
        undos.push(c);
        if (options.undo) return options.undo();
        state.style = "few";
        state.locked = [...(c.body["ids"] as string[])];
        state.open = state.open.filter((id) => !state.locked.includes(id));
        return response(200, { style: "few", chosenOn: "2026-10-18", removed: c.body["ids"] });
      }
      if (path !== "/onboarding/style") return response(404, {});
      if (init?.method !== "PUT") return response(200, { style: state.style, chosen: true });
      const c = call(init);
      puts.push(c);
      const style = c.body["style"] as "few" | "many";
      const opened = style === "many" && state.style === "few" ? [...state.locked] : [];
      state.open.push(...opened);
      state.locked = style === "many" ? [] : state.locked;
      state.style = style;
      return response(200, { style, chosenOn: "2026-10-18", opened });
    }),
  );
  return { puts, undos, unlockReads: () => unlockReads, state };
}

const show = () =>
  render(
    <AnnouncerProvider>
      <KeeperStyleSection api="http://api" token={token} />
    </AnnouncerProvider>,
  );
/** What the announcer says (its polite live region, `sr-only`). */
const announced = () =>
  document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]')?.textContent ?? "";
const undoButton = () => screen.queryByRole("button", { name: "Rückgängig: Alles offen" });
const select = () => screen.getByRole<HTMLSelectElement>("combobox");
/** The line on the page with this text: the live region (`sr-only`) holds the same words and is not meant. */
const shownLine = (text: string) =>
  screen.queryAllByText(text).find((el) => el.closest(".sr-only") === null);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The keeper picks "Ich verwalte viel, zeig mir alles" and the result line shows its undo. */
async function switchToMany() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  show();
  await user.selectOptions(await screen.findByRole("combobox"), "many");
  await screen.findByRole("button", { name: "Rückgängig: Alles offen" });
  return user;
}

describe("US-ONB-03 · US-QS-32 · F-0313 the switch to many offers its undo (SG-FEED-03, SG-SHEET-06)", () => {
  it("US-ONB-03 after the switch to many the result line says what happened and offers Rückgängig, announced once", async () => {
    const api = fakeServer({ style: "few", locked: ["friends", "swaps"] });
    await switchToMany();
    expect(api.puts).toHaveLength(1);
    const box = undoButton()?.closest("div");
    expect(box?.textContent).toContain("Alles ist jetzt offen.");
    expect(box?.textContent).toContain("Rückgängig");
    expect(select().value).toBe("many");
    // One channel (SG-FEED-02): the shared live region says it; the line is no second live region.
    expect(announced()).toBe("Alles ist jetzt offen.");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-ONB-03 Rückgängig within 8 s sends the opened functions, goes back to few and locks them again", async () => {
    const api = fakeServer({ style: "few", locked: ["friends", "swaps"] });
    const user = await switchToMany();
    const reads = api.unlockReads();
    await user.click(undoButton() as HTMLElement);
    await waitFor(() => expect(undoButton()).toBeNull());
    expect(api.undos).toHaveLength(1);
    expect(api.undos[0]?.body).toMatchObject({ ids: ["friends", "swaps"] });
    expect(typeof api.undos[0]?.body["timeZone"]).toBe("string");
    expect(api.undos[0]?.key).toBeTruthy();
    expect(select().value).toBe("few");
    expect(api.state.style).toBe("few");
    expect(api.state.locked).toEqual(["friends", "swaps"]);
    // The lock state is read again, so the line says what is the case (still locked: the announcer says it, no second box).
    await waitFor(() => expect(api.unlockReads()).toBeGreaterThan(reads));
    await waitFor(() =>
      expect(announced()).toBe("Neue Funktionen zeigt dir die App nach und nach."),
    );
    expect(shownLine("Alles ist jetzt offen.")).toBeUndefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-QS-32 · SG-FEED-03 after 8 s the button is gone and the line stays, without a second announcement", async () => {
    fakeServer({ style: "few", locked: ["friends"] });
    await switchToMany();
    // The fake clock also follows the real one a little (`shouldAdvanceTime`), so the check keeps a margin.
    act(() => vi.advanceTimersByTime(UNDO_MS - 1500));
    expect(undoButton()).not.toBeNull();
    act(() => vi.advanceTimersByTime(1500));
    expect(undoButton()).toBeNull();
    // The line stays in place; the live region still holds its one announcement.
    expect(shownLine("Alles ist jetzt offen.")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(announced()).toBe("Alles ist jetzt offen.");
    expect(select().value).toBe("many");
  });

  it("US-QS-32 · SG-BASE-01 the undo never takes the focus from the select, and it returns there when the button goes", async () => {
    fakeServer({ style: "few", locked: ["friends"] });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show();
    const field = await screen.findByRole<HTMLSelectElement>("combobox");
    field.focus();
    await user.selectOptions(field, "many");
    await screen.findByRole("button", { name: "Rückgängig: Alles offen" });
    expect(document.activeElement).toBe(field);
    await user.tab();
    // "Mehr erfahren" sits between the select and the result line, as it does visually.
    await user.tab();
    expect(document.activeElement).toBe(undoButton());
    act(() => vi.advanceTimersByTime(UNDO_MS));
    expect(undoButton()).toBeNull();
    expect(document.activeElement).toBe(field);
  });

  it("US-ONB-03 a switch that opened nothing has nothing to undo: the plain line, no button", async () => {
    fakeServer({ style: "few", locked: [] });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show();
    await user.selectOptions(await screen.findByRole("combobox"), "many");
    expect((await screen.findByRole("status")).textContent).toBe("Alles ist jetzt offen.");
    expect(screen.queryByRole("button", { name: /Rückgängig/ })).toBeNull();
  });

  it("US-QS-32 picking an answer by hand ends the offer: the old undo would be refused", async () => {
    const api = fakeServer({ style: "few", locked: ["friends"] });
    const user = await switchToMany();
    await user.selectOptions(select(), "few");
    await waitFor(() => expect(api.puts).toHaveLength(2));
    await waitFor(() => expect(undoButton()).toBeNull());
    expect(api.undos).toHaveLength(0);
  });

  it("US-ONB-03 US-QS-32 a double tap on Rückgängig sends one request and dims only the tapped button", async () => {
    let answer: () => void = () => undefined;
    const api = fakeServer({
      style: "few",
      locked: ["friends"],
      undo: () =>
        new Promise<Response>((done) => {
          answer = () => done(new Response(JSON.stringify({ style: "few", removed: [] })));
        }),
    });
    const user = await switchToMany();
    const button = undoButton() as HTMLElement;
    await user.click(button);
    await user.click(button);
    await waitFor(() => expect(api.undos).toHaveLength(1));
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-busy")).toBe("true");
    // The select was not tapped: it is not dimmed, and it takes no other choice while the undo runs.
    expect(select().getAttribute("aria-disabled")).toBeNull();
    await user.selectOptions(select(), "few");
    expect(api.puts).toHaveLength(1);
    expect(select().value).toBe("many");
    await act(async () => answer());
    await waitFor(() => expect(select().value).toBe("few"));
    expect(api.undos).toHaveLength(1);
  });
});

describe("US-ONB-03 · P-10 · F-0313 a refused undo says why and keeps the state", () => {
  it("US-ONB-03 when the style is no longer many the refusal text shows, the select stays on many", async () => {
    fakeServer({
      style: "few",
      locked: ["friends"],
      undo: () => response(409, { error: { code: "onboarding.style_not_many", text: "raw" } }),
    });
    const user = await switchToMany();
    await user.click(undoButton() as HTMLElement);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(ERROR_TEXTS["onboarding.style_not_many"]);
    expect(alert.textContent).not.toContain("raw");
    expect(select().value).toBe("many");
    // The window is still open, so the keeper can try again.
    expect(undoButton()).not.toBeNull();
  });

  it("US-ONB-03 a coarse failure shows the generic German text, never the server text", async () => {
    fakeServer({
      style: "few",
      locked: ["friends"],
      undo: () => response(500, { error: { code: "internal", text: "stack trace" } }),
    });
    const user = await switchToMany();
    await user.click(undoButton() as HTMLElement);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Es ist ein Fehler aufgetreten. Versuche es später erneut.");
    expect(select().value).toBe("many");
  });

  it("US-ONB-03 when the server does not answer, the refusal shows and the style stays many", async () => {
    fakeServer({
      style: "few",
      locked: ["friends"],
      undo: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    const user = await switchToMany();
    await user.click(undoButton() as HTMLElement);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(select().value).toBe("many");
  });

  it("US-ONB-03 a repeated undo after a refusal clears the refusal when it works", async () => {
    let calls = 0;
    const api = fakeServer({
      style: "few",
      locked: ["friends"],
      undo: () => {
        calls += 1;
        return calls === 1
          ? response(500, { error: { code: "internal", text: "x" } })
          : response(200, { style: "few", chosenOn: "2026-10-18", removed: ["friends"] });
      },
    });
    const user = await switchToMany();
    await user.click(undoButton() as HTMLElement);
    await screen.findByRole("alert");
    await user.click(undoButton() as HTMLElement);
    await waitFor(() => expect(select().value).toBe("few"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(api.undos).toHaveLength(2);
  });
});

describe("US-ONB-03 · F-0313 after the undo the line says what is the case", () => {
  it("US-ONB-03 with every function open already, the line says that nothing locks again", async () => {
    const api = fakeServer({ style: "few", locked: ["friends"] });
    const user = await switchToMany();
    // The server answers the undo, but the keeper's account reads all functions as open (a tap opened them meanwhile).
    api.state.open.push("friends");
    api.state.locked = [];
    const answer = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/onboarding/style/undo")
        return new Response(JSON.stringify({ style: "few", removed: [] }), { status: 200 });
      if (path === "/onboarding/unlocks")
        return new Response(JSON.stringify({ functions: [{ id: "wishlist", state: "open" }] }), {
          status: 200,
        });
      return (answer as typeof fetch)(url, init);
    });
    await user.click(undoButton() as HTMLElement);
    const line = await screen.findByRole("status");
    expect(within(line).getByText(/bleibt offen/)).toBeTruthy();
    expect(undoButton()).toBeNull();
  });
});
