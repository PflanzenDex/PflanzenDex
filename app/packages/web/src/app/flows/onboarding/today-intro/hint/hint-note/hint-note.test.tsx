// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HINT_MAX_WORDS } from "@pflanzendex/core";
import type { NoteOccasion } from "../hint-api";
import table from "../hint.de.json";
import { HintNote } from "./hint-note";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

/** Records the hint requests of the note; `answer` is the status of every write. */
function server(answer = 200) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      calls.push(`${init?.method ?? "GET"} ${u.pathname}`);
      return response(answer, { occasion: u.pathname.split("/").at(-1) });
    }),
  );
  return calls;
}

/** One token function for every render, as the app passes it: a new function would send the "shown" mark again. */
const token = async () => "tok";
const note = (occasion: NoteOccasion, onGone = vi.fn(), decided = false) => (
  <MemoryRouter>
    <HintNote
      occasion={occasion}
      api="http://api"
      token={token}
      onGone={onGone}
      decided={decided}
    />
  </MemoryRouter>
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-ONB-07 · SG-COPY-05 each hint is one short sentence, exact", () => {
  it("US-ONB-07 · US-QS-32 the plant note under Messen reads exactly 'Miss sie, um ihr Wachstum zu sehen.'", async () => {
    server();
    render(note("first_plant_saved"));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    expect(status.textContent).toBe("Miss sie, um ihr Wachstum zu sehen.");
  });

  it("US-ONB-07 · US-QS-32 the growth note reads exactly 'Foto und Größe zeigen ihr Wachstum.'", async () => {
    server();
    render(note("first_measurement"));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    expect(status.textContent).toBe("Foto und Größe zeigen ihr Wachstum.");
  });

  it("US-ONB-07 · US-QS-32 the function note reads exactly 'Neu unter „Was die App kann“.' and its phrase opens the function overview", async () => {
    server();
    render(note("function_unlocked"));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    expect(status.textContent).toBe("Neu unter „Was die App kann“.");
    const link = screen.getByRole("link", { name: "„Was die App kann“" });
    expect(link.getAttribute("href")).toBe("/account/functions");
  });

  it("US-ONB-07 · no note carries the old wording or a 'Mehr erfahren' link", async () => {
    server();
    render(note("first_measurement"));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    expect(status.textContent).not.toMatch(/Mehr erfahren|Okay|Du kannst jetzt messen/);
    expect(screen.queryByRole("link", { name: /Mehr erfahren/ })).toBeNull();
  });
});

describe("US-ONB-07 · SG-ONB-02 the note closes with its X, named Hinweis schließen", () => {
  it("US-ONB-07 · SG-COPY-02 the close control is an icon named Hinweis schließen, with no text beside it", async () => {
    server();
    render(note("first_plant_saved"));
    const close = await screen.findByRole("button", { name: "Hinweis schließen" });
    expect(close.querySelector("svg")).not.toBeNull();
    expect(close.textContent).toBe("");
  });

  it("US-ONB-07 closing stores the dismissal for the account and tells the place to drop the note", async () => {
    const calls = server();
    const onGone = vi.fn();
    render(note("first_measurement", onGone));
    await userEvent.click(await screen.findByRole("button", { name: "Hinweis schließen" }));
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    expect(calls).toContain("PUT /onboarding/hints/first_measurement");
  });

  it("US-QS-32 · P-10 a dismissal that cannot be stored keeps the note and says so", async () => {
    server(500);
    render(note("first_plant_saved"));
    await userEvent.click(await screen.findByRole("button", { name: "Hinweis schließen" }));
    expect((await screen.findByRole("alert")).textContent).toContain("nicht sichern");
    expect(screen.getByRole("status", { name: "Hinweis" })).toBeTruthy();
  });
});

const GESTURE_SENTENCE = "Wischen: rechts Ja, links Nein, hoch Später. Hoch ist kein stärkeres Ja.";
const GESTURE_OCCASIONS = ["deck_gestures", "match_gestures"] as const;

describe.each(GESTURE_OCCASIONS)("US-ENT-01 · US-TAU-02 the gesture note %s", (occasion) => {
  it("US-ENT-01 · US-TAU-02 names the three gestures and says that up is Später, in at most 12 words", async () => {
    server();
    render(note(occasion));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    const sentence = status.querySelector("p");
    expect(sentence?.textContent).toBe(GESTURE_SENTENCE);
    expect(table.deckGestures).toBe(GESTURE_SENTENCE);
    expect(GESTURE_SENTENCE.split(/\s+/).length).toBeLessThanOrEqual(HINT_MAX_WORDS);
  });

  it("US-ENT-01 · US-TAU-02 NFR-13 stands beside three labelled chips, in the order of the swipe: Nein (left), Später (up), Ja (right)", async () => {
    server();
    render(note(occasion));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    const chips = Array.from(status.querySelectorAll("li"));
    expect(chips.map((chip) => chip.textContent)).toEqual(["Nein", "Später", "Ja"]);
    // Each chip has its word and an arrow glyph, so neither colour nor the icon alone carries the meaning.
    const arrows = chips.map((chip) => chip.querySelector("svg")?.getAttribute("class") ?? "");
    expect(arrows[0]).toContain("lucide-arrow-left");
    expect(arrows[1]).toContain("lucide-arrow-up");
    expect(arrows[2]).toContain("lucide-arrow-right");
    // The sentence says the same, so a screen reader skips the chips instead of reading the answers twice.
    expect(chips[0]?.closest("ul")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-ENT-01 · US-TAU-02 the chips are text, not controls: the close icon is the only button", async () => {
    server();
    render(note(occasion));
    await screen.findByRole("status", { name: "Hinweis" });
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Hinweis schließen",
    ]);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("US-ENT-01 · US-TAU-02 the close icon (44 px) stores the dismissal of its own occasion and tells the deck to drop the note", async () => {
    const calls = server();
    const onGone = vi.fn();
    render(note(occasion, onGone));
    const close = await screen.findByRole("button", { name: "Hinweis schließen" });
    expect(close.className).toContain("min-h-[44px]");
    await userEvent.click(close);
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    expect(calls).toContain(`PUT /onboarding/hints/${occasion}`);
  });

  it("US-ENT-01 · US-TAU-02 the keyboard closes it: Tab reaches the close icon and Enter dismisses", async () => {
    const calls = server();
    const onGone = vi.fn();
    render(note(occasion, onGone));
    await screen.findByRole("status", { name: "Hinweis" });
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Hinweis schließen" }));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    expect(calls.filter((c) => c === `PUT /onboarding/hints/${occasion}`)).toHaveLength(2);
  });

  it("US-ENT-01 · US-TAU-02 a decided card dismisses the note with the same save, once, without a click", async () => {
    const calls = server();
    const onGone = vi.fn();
    const view = render(note(occasion, onGone));
    await screen.findByRole("status", { name: "Hinweis" });
    expect(onGone).not.toHaveBeenCalled();
    view.rerender(note(occasion, onGone, true));
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    view.rerender(note(occasion, onGone, true));
    expect(calls.filter((c) => c === `PUT /onboarding/hints/${occasion}`)).toHaveLength(2);
    expect(onGone).toHaveBeenCalledOnce();
  });

  it("US-ENT-01 · US-TAU-02 P-10 a dismissal by a decided card that cannot be stored keeps the note and asks nothing of the keeper; the close icon tries again", async () => {
    server(500);
    const onGone = vi.fn();
    const view = render(note(occasion, onGone));
    await screen.findByRole("status", { name: "Hinweis" });
    view.rerender(note(occasion, onGone, true));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(1));
    expect(onGone).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status", { name: "Hinweis" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    expect((await screen.findByRole("alert")).textContent).toContain("nicht sichern");
  });
});

describe("US-ONB-07 the plain notes carry no chips", () => {
  it("US-ONB-07 the plant and function notes show their sentence alone", async () => {
    server();
    render(note("first_plant_saved"));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    expect(status.querySelector("ul")).toBeNull();
  });
});
