// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useParams } from "react-router";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { endSheetExit, holdSheetExit, releaseSheetExits } from "@/shared/testing/sheet-exit";
import { filledIn } from "@/shared/ui/button.roles";
import {
  closed,
  keepEditing,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import type { SpeciesView } from "../../species-api";
import { SpeciesPage } from "../species-page";

// US-BES-10 (Q-166): the creator of a rejected proposal proposes it again from the species page.

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const REASON = "Die Quelle fehlt.\nBitte nenne eine Quelle.";
const rejected = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  genus: "Dracaena",
  epithet: "trifasciata",
  cultivar: null,
  germanName: "Bogenhanf",
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15000,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "Blätter kippen.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Aufrecht.",
  botanicalStory: null,
  source: null,
  reviewStatus: "rejected",
  reviewReason: REASON,
  createdBy: "user",
  own: true,
  version: 2,
  reproposeAvailable: true,
} as unknown as SpeciesView;
/** What the server holds after the send: the same species, in the review queue again. */
const proposed = {
  ...rejected,
  reviewStatus: "proposal",
  reviewReason: null,
  reproposeAvailable: false,
};

type Post = { path: string; key: string | undefined; body: Record<string, unknown> };

/**
 * The server of one rejected proposal: it answers the page with `rejected` until a POST arrived, then with `after`
 * (the state the server moved to). `answer` is the answer to the POST.
 */
function server(opts: { after?: unknown; answer?: () => Promise<Response> } = {}) {
  const posts: Post[] = [];
  let posted = false;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method === "POST") {
        posted = true;
        posts.push({
          path: new URL(String(url)).pathname,
          key: (init.headers as Record<string, string>)["Idempotency-Key"],
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
        });
        return opts.answer ? opts.answer() : response(200, proposed);
      }
      return response(200, posted ? (opts.after ?? proposed) : rejected);
    }),
  );
  return { posts };
}

function KeeperRoute(props: { onChoose: () => void }) {
  const { pageId } = useParams();
  return (
    <SpeciesPage
      api="http://api"
      token={async () => "tok"}
      onChoose={props.onChoose}
      openId={pageId ?? null}
      tab="collection"
    />
  );
}

function Address() {
  const l = useLocation();
  return <p data-testid="address">{`${l.pathname}${l.search}`}</p>;
}

/** The species page of `a1` in its tab, as the app routes it. */
const show = (onChoose = vi.fn(), at = "/collection/species/a1") =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/collection/species/:pageId" element={<KeeperRoute onChoose={onChoose} />} />
      </Routes>
      <Address />
    </MemoryRouter>,
  );

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => setViewportWidth(360));
afterEach(() => {
  releaseSheetExits();
  cleanup();
  vi.unstubAllGlobals();
});

const opener = () => screen.findByRole("button", { name: "Erneut vorschlagen" });
const layer = () => screen.findByRole("dialog", { name: "Art vorschlagen" });
/** Step 2 of the open layer and its "Vorschlag sichern". */
async function toStepTwo() {
  await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
  await screen.findByText(/Schritt 2 von 2/);
}

describe("US-BES-10 · Q-166 the page of my rejected proposal", () => {
  it("US-BES-10 · Q-166 its one filled action is 'Erneut vorschlagen'; 'Pflanze anlegen' is not offered (SG-BTN-02, P-09)", async () => {
    server();
    show();
    const again = await opener();
    expect(screen.queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
    const article = again.closest("article") as HTMLElement;
    expect(filledIn(article).map((b) => b.textContent)).toEqual(["Erneut vorschlagen"]);
    expect(again.getAttribute("aria-haspopup")).toBe("dialog");
    expect(again.getAttribute("aria-expanded")).toBe("false");
  });

  it("US-QS-32 · SG-SHAPE-02 · NFR-13 'Erneut vorschlagen' is as wide as its whole label, so its pill holds one line (issue 1875)", async () => {
    server();
    show();
    const classes = (await opener()).className.split(" ");
    expect(classes).toContain("min-w-fit");
    expect(classes).toContain("flex-1");
    expect(classes).not.toContain("whitespace-nowrap");
    expect(classes).toContain("min-h-[44px]"); // SG-BTN-07: 44 px
  });

  it("US-BES-10 · Q-166 the chip 'Zurückgewiesen' stays and the reason is a neutral block under the title, not an amber hint (SG-COLOR-04)", async () => {
    server();
    show();
    await opener();
    expect(screen.getByText("Zurückgewiesen")).toBeTruthy();
    const label = screen.getByText("Grund der Zurückweisung");
    const block = label.closest("dl") as HTMLElement;
    expect(block.textContent).toContain("Die Quelle fehlt.");
    expect(block.textContent).toContain("Bitte nenne eine Quelle.");
    expect(block.className).toContain("border-border");
    expect(block.className).not.toMatch(/warning/);
    // The rejected text is gone from the hints, and so is the look of a warning around the reason.
    expect(screen.queryByText(/nicht freigegeben/)).toBeNull();
    expect(screen.queryByText(/Schlage die Art mit korrigierten Angaben erneut vor/)).toBeNull();
    expect(
      Array.from(document.querySelectorAll("[class*='bg-warning']")).some((el) =>
        (el.textContent ?? "").includes("Quelle fehlt"),
      ),
    ).toBe(false);
  });

  it("US-BES-10 · Q-166 · SG-COLOR-04 a hint that holds for every status is a muted line beside the neutral reason (only the genus is given)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, { ...rejected, epithet: null })),
    );
    show();
    await opener();
    const hint = screen.getByText(/Nur die Gattung ist angegeben/);
    expect(hint.className).not.toMatch(/warning/);
    expect(hint.className).toContain("text-muted-foreground");
    expect(screen.queryByText(/nicht freigegeben/)).toBeNull();
    expect(screen.getByText("Grund der Zurückweisung")).toBeTruthy();
  });

  it("US-BES-10 · Q-166 a species that is not my rejected proposal keeps 'Pflanze anlegen' and shows no 'Erneut vorschlagen'", async () => {
    const reviewed = { ...rejected, reviewStatus: "reviewed", reviewReason: null, own: false };
    delete (reviewed as { reproposeAvailable?: boolean }).reproposeAvailable;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, reviewed)),
    );
    const onChoose = vi.fn();
    show(onChoose);
    await userEvent.click(await screen.findByRole("button", { name: "Pflanze anlegen" }));
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Erneut vorschlagen" })).toBeNull();
    expect(screen.queryByText("Grund der Zurückweisung")).toBeNull();
  });

  it("US-BES-10 · Q-166 a rejected species that the server does not offer again has no action to repropose", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, { ...rejected, reproposeAvailable: false })),
    );
    show();
    await screen.findByText("Zurückgewiesen");
    expect(screen.queryByRole("button", { name: "Erneut vorschlagen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
  });
});

describe("US-BES-10 · Q-166 'Erneut vorschlagen' opens 'Art vorschlagen' with the rejected values", () => {
  it("US-BES-10 · Q-166 the layer is named in the address, shows the reason above the form and starts with the rejected values", async () => {
    server();
    show();
    await userEvent.click(await opener());
    const dialog = await layer();
    expect(screen.getByTestId("address").textContent).toContain("sheet=repropose");
    const reason = within(dialog).getByText("Grund der Zurückweisung").closest("dl") as HTMLElement;
    expect(reason.textContent).toContain("Die Quelle fehlt.");
    const name = within(dialog).getByLabelText(/Lateinischer Name/) as HTMLInputElement;
    expect(name.value).toBe("Dracaena trifasciata");
    expect(reason.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect((within(dialog).getByLabelText(/Wachstumsmaß/) as HTMLSelectElement).value).toBe(
      "height",
    );
    await toStepTwo();
    expect(
      (within(dialog).getByLabelText(/Vergeilungsanzeichen/) as HTMLTextAreaElement).value,
    ).toBe("Blätter kippen.");
    expect((within(dialog).getByLabelText(/Erfolgskriterien/) as HTMLTextAreaElement).value).toBe(
      "Aufrecht.",
    );
    expect((within(dialog).getByLabelText(/Lichtbedarf/) as HTMLInputElement).value).toBe("15.000");
    expect((within(dialog).getByLabelText(/Deutscher Name/) as HTMLInputElement).value).toBe(
      "Bogenhanf",
    );
  });

  it("US-BES-10 · Q-166 sending writes to the repropose route with an Idempotency-Key, closes the layer and the page shows the proposal again", async () => {
    const s = server();
    show();
    await userEvent.click(await opener());
    const dialog = await layer();
    await toStepTwo();
    const german = within(dialog).getByLabelText(/Deutscher Name/) as HTMLInputElement;
    await userEvent.clear(german);
    await userEvent.type(german, "Bogenhanf, korrigiert");
    await userEvent.click(within(dialog).getByRole("button", { name: "Vorschlag sichern" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(s.posts).toHaveLength(1);
    expect(s.posts[0]?.path).toBe("/species/a1/repropose");
    expect(s.posts[0]?.key).toBeTruthy();
    expect(s.posts[0]?.body).toMatchObject({
      latinName: "Dracaena trifasciata",
      germanName: "Bogenhanf, korrigiert",
      // The field shows "15.000" (SG-FMT-02); the number that goes out is the rejected one, not 15.
      lightDemandLux: 15000,
      etiolationSigns: "Blätter kippen.",
      successCriteria: "Aufrecht.",
    });
    // The page behind shows the new state, on the same address (the id stays), and no action is left.
    expect(await screen.findByText("Vorschlag")).toBeTruthy();
    expect(screen.queryByText("Zurückgewiesen")).toBeNull();
    expect(screen.queryByRole("button", { name: "Erneut vorschlagen" })).toBeNull();
    expect(screen.queryByText("Grund der Zurückweisung")).toBeNull();
    expect(screen.getByTestId("address").textContent).toBe("/collection/species/a1");
    const note = screen.getByRole("status", { name: "" });
    expect(note.textContent).toBe(
      "Erneut vorgeschlagen. Nur du siehst die Art, bis sie geprüft ist.",
    );
  }, 20_000);

  it("US-BES-10 · Q-166 while the sheet slides out it keeps the rejected values, and the note takes the focus once the layer has left", async () => {
    holdSheetExit();
    server();
    show();
    await userEvent.click(await opener());
    const dialog = await layer();
    await toStepTwo();
    await userEvent.click(within(dialog).getByRole("button", { name: "Vorschlag sichern" }));
    // The page behind shows the new state already, the sheet on top still shows what was sent (it does not change under the keeper).
    expect(await screen.findByText("Vorschlag")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Art vorschlagen" })).toBeTruthy();
    expect((within(dialog).getByLabelText(/Erfolgskriterien/) as HTMLTextAreaElement).value).toBe(
      "Aufrecht.",
    );
    // The sheet is modal, so the page behind is hidden from the accessibility tree until the sheet is gone.
    const note = screen.getByRole("status", { hidden: true });
    expect(document.activeElement).not.toBe(note);
    await vi.waitFor(() =>
      expect(document.querySelector("[data-vaul-drawer]")?.getAttribute("data-state")).toBe(
        "closed",
      ),
    );
    endSheetExit();
    await vi.waitFor(() => expect(screen.queryByLabelText(/Erfolgskriterien/)).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(note));
    expect(screen.queryByRole("alert")).toBeNull();
  }, 20_000);

  it("US-BES-10 · Q-166 a duplicate names its code text and offers the species that exists", async () => {
    const existing = {
      ...rejected,
      id: "b2",
      latinName: "Sansevieria trifasciata",
      reviewStatus: "reviewed",
    };
    const s = server({
      after: rejected,
      answer: () =>
        response(409, {
          error: { code: "species.duplicate", text: "roh", data: { existing } },
        }),
    });
    show();
    await userEvent.click(await opener());
    const dialog = await layer();
    await toStepTwo();
    await userEvent.click(within(dialog).getByRole("button", { name: "Vorschlag sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_TEXTS["species.duplicate"]);
    expect(alert.textContent).not.toContain("roh");
    expect(s.posts).toHaveLength(1);
    // The layer stays open with the rejected values, and the page behind still offers to repropose.
    expect(screen.getByRole("dialog", { name: "Art vorschlagen" })).toBeTruthy();
    await userEvent.click(
      within(dialog).getByRole("button", {
        // US-QS-32 · SG-TYPE-08: German name first.
        name: "Vorhandene Art ansehen: Bogenhanf (Sansevieria trifasciata)",
      }),
    );
    await vi.waitFor(() =>
      expect(screen.getByTestId("address").textContent).toContain("/species/b2"),
    );
  }, 20_000);

  it("US-BES-10 · Q-166 'review.not_rejected' shows its code text, and the page behind loads the state the server holds", async () => {
    server({
      answer: () =>
        response(409, {
          error: { code: "review.not_rejected", text: "roh" },
        }),
    });
    show();
    await userEvent.click(await opener());
    const dialog = await layer();
    await toStepTwo();
    await userEvent.click(within(dialog).getByRole("button", { name: "Vorschlag sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_TEXTS["review.not_rejected"]);
    expect(alert.textContent).not.toContain("roh");
    // The server moved on: the page shows the proposal and no action to repropose; the form on screen is unchanged.
    expect(await screen.findByText("Vorschlag")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Erneut vorschlagen" })).toBeNull();
    expect((within(dialog).getByLabelText(/Erfolgskriterien/) as HTMLTextAreaElement).value).toBe(
      "Aufrecht.",
    );
  }, 20_000);
});

describe("US-BES-10 · Q-166 leaving without a send changes nothing, and the keyboard reaches every step", () => {
  it("US-BES-10 · Q-166 Escape closes the layer, nothing is sent and the focus returns to 'Erneut vorschlagen'", async () => {
    const s = server();
    show();
    const again = await opener();
    again.focus();
    await userEvent.keyboard("{Enter}");
    const dialog = await layer();
    expect(dialog).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(s.posts).toHaveLength(0);
    expect(screen.getByText("Zurückgewiesen")).toBeTruthy();
    expect(screen.getByText("Grund der Zurückweisung")).toBeTruthy();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Erneut vorschlagen" }),
      ),
    );
    expect(screen.getByTestId("address").textContent).toBe("/collection/species/a1");
  });

  it("US-BES-10 · Q-166 'Abbrechen' closes the layer without a write", async () => {
    const s = server();
    show();
    await userEvent.click(await opener());
    const dialog = await layer();
    await userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(s.posts).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Erneut vorschlagen" })).toBeTruthy();
  });

  it("US-BES-10 · Q-166 a link with ?sheet=repropose opens the layer at once, and the send works from the keyboard", async () => {
    const s = server();
    show(vi.fn(), "/collection/species/a1?sheet=repropose");
    const dialog = await layer();
    expect(within(dialog).getByText(/Schritt 1 von 2/)).toBeTruthy();
    const next = within(dialog).getByRole("button", { name: "Weiter" });
    next.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByText(/Schritt 2 von 2/);
    const send = within(dialog).getByRole("button", { name: "Vorschlag sichern" });
    send.focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(s.posts).toHaveLength(1);
    // The opener is gone with the rejected state, so the note takes the focus (the focus does not fall to the body).
    const note = await screen.findByRole("status");
    await vi.waitFor(() => expect(document.activeElement).toBe(note));
  }, 20_000);
});

describe("US-QS-32 · SG-FORM-06 the layer of a rejected proposal asks before changed values are dropped", () => {
  it("US-QS-32 · SG-FORM-06 a changed value and Escape ask; Weiter bearbeiten keeps it", async () => {
    server();
    show();
    await userEvent.click(await opener());
    const dialog = await layer();
    const name = within(dialog).getByLabelText(/Lateinischer Name/) as HTMLInputElement;
    await userEvent.type(name, "x");
    await userEvent.keyboard("{Escape}");
    await keepEditing(name, "Dracaena trifasciatax");
    expect(screen.getByTestId("address").textContent).toContain("sheet=repropose");
  });

  it("US-QS-32 · SG-FORM-06 the rejected values as they came close without a question", async () => {
    server();
    show();
    await userEvent.click(await opener());
    await layer();
    await userEvent.keyboard("{Escape}");
    await closed("Art vorschlagen");
  });
});
