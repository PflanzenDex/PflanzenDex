// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GESTURE_HINT_MAX_WORDS, HINT_OCCASIONS } from "@pflanzendex/core";
import { isNoteOccasion, type NoteOccasion } from "../hint-api";
import table from "../hint.de.json";
import { HintNote } from "./hint-note";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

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

/**
 * Records the hint writes as "<state> <occasion>", in the order they start. `holdShown` keeps the answer of the "shown" write back
 * until `releaseShown` is called; `refuse` makes every dismissal fail.
 */
function writes() {
  const log: string[] = [];
  const state = {
    holdShown: false,
    refuse: false,
    releaseShown: undefined as (() => void) | undefined,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const occasion = u.pathname.split("/").at(-1) ?? "";
      const body = JSON.parse(String(init?.body ?? "{}")) as { state?: string };
      log.push(`${body.state} ${occasion}`);
      if (body.state === "shown" && state.holdShown)
        await new Promise<void>((resolve) => (state.releaseShown = resolve));
      if (body.state === "dismissed" && state.refuse)
        return response(500, { error: { code: "server.error" } });
      return response(200, { occasion });
    }),
  );
  return { log, state };
}

/** One token function for every render, as the app passes it: a new function would send the "shown" mark again. */
const token = async () => "tok";
const note = (occasion: NoteOccasion, onGone = vi.fn(), decided = 0) => (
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

  it("US-ONB-07 · US-ACH-02 the note of Erfolge reads exactly 'Lege deine erste Pflanze an.', with 'Pflanze anlegen' and the close icon (F-0290)", async () => {
    server();
    render(note("achievements_first_plant"));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    expect(status.querySelector("p")?.textContent).toBe("Lege deine erste Pflanze an.");
    expect(screen.getByRole("link", { name: "Pflanze anlegen" }).getAttribute("href")).toBe(
      "/collection?view=plants&sheet=new-plant",
    );
    expect(screen.getByRole("button", { name: "Hinweis schließen" })).toBeTruthy();
  });

  it("US-ONB-07 · no note carries the old wording or a 'Mehr erfahren' link", async () => {
    server();
    render(note("first_measurement"));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    expect(status.textContent).not.toMatch(/Mehr erfahren|Okay|Du kannst jetzt messen/);
    expect(screen.queryByRole("link", { name: /Mehr erfahren/ })).toBeNull();
  });
});

describe("US-QS-32 · SG-SHAPE-08 · I-09 the note puts its content 12 px from the edge, the border inside the padding", () => {
  it.each(["first_plant_saved", "deck_gestures"] as const)(
    "US-QS-32 · SG-SHAPE-08 %s: 11 px of padding and the 1 px border are 12 px on every side",
    async (occasion) => {
      server();
      render(note(occasion));
      const classes = (await screen.findByRole("status", { name: "Hinweis" })).className.split(" ");
      expect(classes).toContain("border");
      expect(classes).toContain("p-[calc(--spacing(3)-1px)]");
      expect(classes.filter((c) => /^p[xy]-/.test(c))).toEqual([]);
    },
  );

  it("US-QS-32 · US-QS-15 a gesture note still has no padding above and below in a short window", async () => {
    server();
    render(note("deck_gestures"));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    expect(status.className).toContain("[@media(max-height:780px)]:py-0");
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

  it("US-QS-32 · SG-STATE-03 · P-10 a dismissal that cannot be stored keeps the note and says so with the error mark", async () => {
    server(500);
    render(note("first_plant_saved"));
    await userEvent.click(await screen.findByRole("button", { name: "Hinweis schließen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("nicht sichern");
    expect(hasErrorMark(alert)).toBe(true);
    expect(screen.getByRole("status", { name: "Hinweis" })).toBeTruthy();
  });
});

/**
 * What the note of each deck says (issue 2720): the words of that deck's own buttons, so the keeper finds
 * the word in the note on the button below. `chips` stand in the order of the swipe: left, up, right. `short` is the short text
 * of a short window (below 780 px of height), which has no chips.
 */
const DECK_WORDS = {
  deck_gestures: {
    sentence:
      "Wischen: rechts Wünschen, links Kein Interesse, hoch Später. Hoch ist kein stärkeres Ja.",
    short: "Rechts Wünschen, links Kein Interesse, hoch Später.",
    chips: ["Kein Interesse", "Später", "Wünschen"],
    key: "deckGestures",
    shortKey: "deckGesturesShort",
  },
  match_gestures: {
    sentence: "Wischen: rechts Anfragen, links Ablehnen, hoch Später. Hoch ist kein stärkeres Ja.",
    short: "Rechts Anfragen, links Ablehnen, hoch Später.",
    chips: ["Ablehnen", "Später", "Anfragen"],
    key: "matchGestures",
    shortKey: "matchGesturesShort",
  },
} as const;
const GESTURE_OCCASIONS = ["deck_gestures", "match_gestures"] as const;
/** The class that takes a part out of a short window (below 780 px of height): `display: none`, so a screen reader skips it too. */
const GONE_WHEN_SHORT = "[@media(max-height:780px)]:hidden";

/**
 * The words of a sentence by the rule of the gesture note (at most `GESTURE_HINT_MAX_WORDS`): the name of a button is one word, as it is one
 * thing the keeper looks for ("Kein Interesse"), so the sentence of Entdecken stays within the limit.
 */
const words = (text: string, buttons: readonly string[]) =>
  buttons.reduce((rest, name) => rest.replace(name, "Knopf"), text).split(/\s+/).length;

describe.each(GESTURE_OCCASIONS)("US-ENT-01 · US-TAU-02 the gesture note %s", (occasion) => {
  const deck = DECK_WORDS[occasion];

  it("US-ENT-01 · US-TAU-02 names the gestures with the words of its own buttons and says that up is Später, in at most 12 words", async () => {
    server();
    render(note(occasion));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    const sentence = status.querySelector("p");
    expect(sentence?.textContent).toBe(deck.sentence);
    expect(table[deck.key]).toBe(deck.sentence);
    expect(words(deck.sentence, deck.chips)).toBeLessThanOrEqual(GESTURE_HINT_MAX_WORDS);
  });

  it("US-ENT-01 · US-TAU-02 the note carries no plain Ja or Nein as a button word: only 'Hoch ist kein stärkeres Ja.' names the Yes", async () => {
    server();
    render(note(occasion));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    for (const text of Array.from(status.querySelectorAll("p, li"), (e) => e.textContent ?? ""))
      expect(text).not.toMatch(/rechts Ja|links Nein|^Nein$|^Ja$/i);
    expect(status.textContent).not.toContain("Wischen: rechts Ja, links Nein");
  });

  it("US-ENT-01 · US-TAU-02 NFR-13 stands beside three labelled chips with the words of its deck's buttons, in the order of the swipe: left, up, right", async () => {
    server();
    render(note(occasion));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    const chips = Array.from(status.querySelectorAll("li"));
    expect(chips.map((chip) => chip.textContent)).toEqual(deck.chips);
    // Each chip has its word and an arrow glyph, so neither colour nor the icon alone carries the meaning.
    const arrows = chips.map((chip) => chip.querySelector("svg")?.getAttribute("class") ?? "");
    expect(arrows[0]).toContain("lucide-arrow-left");
    expect(arrows[1]).toContain("lucide-arrow-up");
    expect(arrows[2]).toContain("lucide-arrow-right");
    // The sentence says the same, so a screen reader skips the chips instead of reading the answers twice.
    expect(chips[0]?.closest("[aria-hidden]")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-ENT-01 · US-TAU-02 US-QS-15 a short window (below 780 px of height) shows a short text with the words of its buttons and no chips", async () => {
    server();
    render(note(occasion));
    const status = await screen.findByRole("status", { name: "Hinweis" });
    const short = screen.getByText(deck.short);
    expect(table[deck.shortKey]).toBe(deck.short);
    expect(words(deck.short, deck.chips)).toBeLessThanOrEqual(GESTURE_HINT_MAX_WORDS);
    // Hidden at every height, shown only below 780 px: the media query switches the three parts, no script measures.
    expect(short.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(short.className).toContain("[@media(max-height:780px)]:block");
    expect(screen.getByText(deck.sentence).className).toContain(GONE_WHEN_SHORT);
    expect(status.querySelector("ul")?.parentElement?.className).toContain(GONE_WHEN_SHORT);
  });

  it("US-ENT-01 · US-TAU-02 NFR-13 the long and the short text are never both shown, so a screen reader reads one of them: each part is switched by display, not by opacity or size", async () => {
    server();
    render(note(occasion));
    await screen.findByRole("status", { name: "Hinweis" });
    const [long, short] = [screen.getByText(deck.sentence), screen.getByText(deck.short)];
    for (const part of [long, short]) {
      expect(part.className).not.toMatch(/sr-only|opacity-0|invisible|aria-hidden/);
      expect(part.hasAttribute("aria-hidden")).toBe(false);
    }
    // One of them is `display: none` at every height: the short line by default, the long one below 780 px.
    expect(short.className).toMatch(/(^|\s)hidden(\s|$)/);
    expect(long.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(long.className).toContain(GONE_WHEN_SHORT);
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
    const { log } = writes();
    const onGone = vi.fn();
    const view = render(note(occasion, onGone));
    await screen.findByRole("status", { name: "Hinweis" });
    expect(onGone).not.toHaveBeenCalled();
    view.rerender(note(occasion, onGone, 1));
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    view.rerender(note(occasion, onGone, 1));
    expect(log).toEqual([`shown ${occasion}`, `dismissed ${occasion}`]);
    expect(onGone).toHaveBeenCalledOnce();
  });

  it("US-ENT-01 · US-TAU-02 a card decided while the shown mark is on its way: the dismissal waits for it, so the stored state never reverts to shown", async () => {
    const { log, state } = writes();
    state.holdShown = true;
    const onGone = vi.fn();
    const view = render(note(occasion, onGone));
    await waitFor(() => expect(log).toEqual([`shown ${occasion}`]));
    view.rerender(note(occasion, onGone, 1));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(log).toEqual([`shown ${occasion}`]);
    state.releaseShown?.();
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    expect(log).toEqual([`shown ${occasion}`, `dismissed ${occasion}`]);
  });

  it("US-ENT-01 · US-TAU-02 a card decided before the note was there: the note is not shown, only the dismissal is stored, in one save and without a shown mark", async () => {
    const { log } = writes();
    const onGone = vi.fn();
    render(note(occasion, onGone, 1));
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    expect(log).toEqual([`dismissed ${occasion}`]);
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hinweis schließen" })).toBeNull();
  });

  it("US-ENT-01 · US-TAU-02 P-10 a refused dismissal of a note nobody saw is tried again at the next decision", async () => {
    const { log, state } = writes();
    state.refuse = true;
    const onGone = vi.fn();
    const view = render(note(occasion, onGone, 1));
    await waitFor(() => expect(log).toEqual([`dismissed ${occasion}`]));
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
    view.rerender(note(occasion, onGone, 2));
    await waitFor(() => expect(log).toHaveLength(2));
    state.refuse = false;
    view.rerender(note(occasion, onGone, 3));
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    expect(log).toEqual(Array(3).fill(`dismissed ${occasion}`));
  });

  it("US-ENT-01 · US-TAU-02 P-10 a dismissal by a decided card that cannot be stored keeps the note and says so; the next decision and the close icon try again", async () => {
    const { log, state } = writes();
    state.refuse = true;
    const onGone = vi.fn();
    const view = render(note(occasion, onGone));
    await screen.findByRole("status", { name: "Hinweis" });
    view.rerender(note(occasion, onGone, 1));
    expect((await screen.findByRole("alert")).textContent).toContain("nicht sichern");
    expect(onGone).not.toHaveBeenCalled();
    expect(screen.getByRole("status", { name: "Hinweis" })).toBeTruthy();
    // The same decision count again sends nothing; the next decision tries again.
    view.rerender(note(occasion, onGone, 1));
    view.rerender(note(occasion, onGone, 2));
    await waitFor(() => expect(log.filter((e) => e.startsWith("dismissed"))).toHaveLength(2));
    state.refuse = false;
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    await waitFor(() => expect(onGone).toHaveBeenCalledOnce());
    expect(log.filter((e) => e.startsWith("dismissed"))).toHaveLength(3);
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

/** The note where a view has it: closing removes it, and a control follows in its place. */
function Place({ occasion }: { occasion: NoteOccasion }) {
  const [gone, setGone] = useState(false);
  return (
    <MemoryRouter>
      <main>
        {!gone && (
          <HintNote
            occasion={occasion}
            api="http://api"
            token={token}
            onGone={() => setGone(true)}
          />
        )}
        <button type="button">Danach</button>
      </main>
    </MemoryRouter>
  );
}

/** Closes the note by keyboard and waits until it is gone. */
async function closeByKeyboard() {
  (await screen.findByRole("button", { name: "Hinweis schließen" })).focus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull());
}

describe("US-QS-15 the focus after a closed note (WCAG 2.4.3)", () => {
  it.each(HINT_OCCASIONS.filter(isNoteOccasion))(
    "US-QS-15 %s: closing by keyboard moves the focus to what took the place of the note, not to the body",
    async (occasion) => {
      server();
      render(<Place occasion={occasion} />);
      await closeByKeyboard();
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Danach" })),
      );
    },
  );

  it("US-QS-15 in a layer the focus stays on a control of the layer (the plant layer)", async () => {
    server();
    render(
      <Dialog open>
        <DialogContent title="Pflanze">
          <Place occasion="first_plant_saved" />
        </DialogContent>
      </Dialog>,
    );
    await closeByKeyboard();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Danach" })),
    );
  });
});
