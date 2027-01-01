// @vitest-environment jsdom
// SG-FORM-06, US-SOZ-10, US-SOZ-11 (issue 3511): the page of a request never drops what was typed without a question: the
// counter-offer of my open request, the reason of a decline or a proposal, and the marker of the handover.
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { goOfflineSignedIn, goOnline } from "@/shared/testing/network-state";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  arrived,
  chevron,
  openDirectly,
  openFromList,
  systemBack,
  tapTab,
  WAYS,
} from "../entry-page/entry-page.test-helpers";
import { RequestPage } from "./request-page";

const API = "http://api";
const token = async () => "tok";
const side = (extra: Record<string, unknown> = {}) => ({
  swapId: "s1",
  role: "recipient",
  otherName: "Anna",
  offerId: "o1",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  type: "cutting",
  mode: "swap",
  counterName: null,
  counterText: "Dazu ein Steckling",
  status: "requested",
  requestedAt: "2026-10-09T10:00:00.000Z",
  reason: null,
  cause: null,
  proposal: false,
  decidedAt: null,
  confirmedGiver: false,
  confirmedRecipient: false,
  specimenName: null,
  givenSpecimenId: null,
  receivedSpecimenId: null,
  handedOverAt: null,
  ...extra,
});

/** A server whose open request changes with each write; `refusals` answer the first writes of the handover. */
function server(extra: Record<string, unknown> = {}, refusals: string[] = []) {
  let row = side(extra);
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") {
        const code = refusals.shift();
        if (code) return answer({ error: { code, text: "raw" } }, 409);
        if (path.endsWith("/handover")) {
          row = side({ ...extra, confirmedRecipient: true });
          return answer({ status: "waiting" });
        }
        return answer({ swapId: "s1", changed: true, status: "declined" });
      }
      if (path === "/swaps") return answer({ received: [row], sent: [] });
      if (path === "/specimens")
        return answer({ specimens: [{ id: "m1", name: "Mein Haworthia", status: "plant" }] });
      if (path === "/sharing") return answer({ shared: [{ specimenId: "m1" }] });
      return answer({}, 404);
    }),
  );
}

const PAGE = {
  path: "/friends/exchange/requests/s1",
  route: "/friends/exchange/requests/:id",
  page: <RequestPage api={API} token={token} swapId="s1" />,
};
const CHANGE = "Gegenangebot ändern: Echte Aloe";
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const button = (name: string) => screen.findByRole("button", { name });
const focused = (name: string) =>
  waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name })));
const counterText = () => screen.findByLabelText<HTMLTextAreaElement>(/Was bietest du an/);

/** The choice of the counter-offer open, with text added to the stored one. */
async function typedCounter() {
  await userEvent.click(await button(CHANGE));
  const field = await counterText();
  await userEvent.type(field, " und Erde");
  return field;
}
const COUNTER = "Dazu ein Steckling und Erde";

beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CLOSERS = [
  { by: "'Abbrechen'", close: () => press("Abbrechen") },
  { by: "the button 'Gegenangebot ändern'", close: () => press(CHANGE) },
];

describe.each(CLOSERS)("US-SOZ-10 · SG-FORM-06 the counter-offer closed by $by", ({ close }) => {
  beforeEach(() => server());

  it("US-SOZ-10 · SG-FORM-06 asks with typed text; 'Weiter bearbeiten' keeps text and focus, 'Eingabe verwerfen' closes with the focus on 'Gegenangebot ändern'", async () => {
    await openFromList(PAGE, "requests");
    const field = await typedCounter();
    await close();
    await keepEditing(field, COUNTER);
    await close();
    await discardInput();
    await focused(CHANGE);
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("US-SOZ-10 · SG-FORM-06 closes at once when nothing was typed, with the focus on 'Gegenangebot ändern'", async () => {
    await openFromList(PAGE, "requests");
    await userEvent.click(await button(CHANGE));
    await counterText();
    await close();
    await focused(CHANGE);
    expect(screen.queryByRole("form")).toBeNull();
    expect(question()).toBeNull();
  });
});

describe("US-SOZ-10 · SG-FORM-06 the counter-offer of my open request", () => {
  beforeEach(() => server());

  it("US-SOZ-10 · SG-FORM-06 a chosen own plant counts as input", async () => {
    await openFromList(PAGE, "requests");
    await userEvent.click(await button(CHANGE));
    await userEvent.selectOptions(await screen.findByLabelText(/Eigene Pflanze/), "m1");
    await press("Abbrechen");
    await discardInput();
    await focused(CHANGE);
  });

  it("US-SOZ-10 · SG-FORM-06 a sent change asks nothing", async () => {
    await openFromList(PAGE, "requests");
    await typedCounter();
    await press("Gegenangebot senden");
    await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
    await chevron();
    await arrived("/friends/exchange?part=requests");
    expect(question()).toBeNull();
  });
});

describe.each(WAYS)("US-SOZ-10 · SG-FORM-06 the page of a request left by $way", (way) => {
  beforeEach(() => server());

  it("US-SOZ-10 · SG-FORM-06 asks with typed text, keeps it, and leaves after a discard", async () => {
    await openFromList(PAGE, "requests");
    const field = await typedCounter();
    // Found before the question: the page behind an open dialog is hidden from the accessibility tree.
    const held = way.held?.() ?? field;
    await way.leave();
    await keepEditing(field, COUNTER, held);
    await arrived(PAGE.path);
    await way.leave();
    await discardInput();
    await arrived(way.to("requests"));
  });
});

describe("US-SOZ-10 · SG-FORM-06 the page of a request opened by its address", () => {
  beforeEach(() => server());

  it("US-SOZ-10 · SG-FORM-06 the typed text survives the list stacked below, and system Back asks", async () => {
    openDirectly(PAGE);
    const field = await typedCounter();
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe(COUNTER);
    await systemBack();
    await keepEditing(field, COUNTER);
    await systemBack();
    await discardInput();
    await arrived("/friends/exchange?part=requests");
  });

  it("US-SOZ-10 · SG-FORM-06 the chevron leads back at once with nothing typed", async () => {
    openDirectly(PAGE);
    await userEvent.click(await button(CHANGE));
    await counterText();
    await chevron();
    await arrived("/friends/exchange?part=requests");
    expect(question()).toBeNull();
  });
});

const waiting = () => screen.findAllByText(/Wird gesendet, sobald du wieder online bist/);

describe("US-QS-10 · US-SOZ-10 · SG-FORM-06 a counter-offer or marker that waits offline is entered input", () => {
  afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    await drainOutbox();
  });

  it("US-QS-10 · US-SOZ-10 · SG-FORM-06 the waiting counter-offer asks nothing when the page is left", async () => {
    server();
    await openFromList(PAGE, "requests");
    await typedCounter();
    goOfflineSignedIn();
    await press("Gegenangebot senden");
    await waiting();
    await chevron();
    await arrived("/friends/exchange?part=requests");
    expect(question()).toBeNull();
  });

  it("US-QS-10 · US-SOZ-10 · SG-FORM-06 text typed after the waiting send stays at the delivery", async () => {
    server();
    await openFromList(PAGE, "requests");
    const field = await typedCounter();
    goOfflineSignedIn();
    await press("Gegenangebot senden");
    await waiting();
    await userEvent.type(field, " und Topf");
    goOnline();
    await screen.findAllByText(/Dein Gegenangebot ist geändert/);
    await new Promise((done) => setTimeout(done, 50));
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe(`${COUNTER} und Topf`);
    await press("Abbrechen");
    await keepEditing(field, `${COUNTER} und Topf`);
  });

  it("US-QS-10 · US-SOZ-11 · SG-FORM-06 the waiting marker asks nothing when the page is left", async () => {
    server({ status: "accepted" }, ["specimen.marker_required"]);
    await openFromList(PAGE, "requests");
    await userEvent.click(await button("Erhalt bestätigen: Echte Aloe"));
    await userEvent.type(await screen.findByLabelText("Kennzeichen"), "rot");
    goOfflineSignedIn();
    await press("Erhalt bestätigen: Echte Aloe");
    await waiting();
    await chevron();
    await arrived("/friends/exchange?part=requests");
    expect(question()).toBeNull();
  });
});

const GIVER = { role: "giver", counterText: null };
const ANSWERS = [
  {
    of: "a decline",
    opener: "Ablehnen: Echte Aloe",
    label: "Grund (optional)",
    send: "Ablehnung senden",
  },
  {
    of: "a proposal",
    opener: "Anderes vorschlagen: Echte Aloe",
    label: "Was möchtest du statt dessen?",
    send: "Vorschlag senden",
  },
];

describe.each(ANSWERS)("US-SOZ-10 · SG-FORM-06 the text of $of", ({ opener, label, send }) => {
  beforeEach(() => server(GIVER));

  async function typed() {
    await userEvent.click(await button(opener));
    const field = await screen.findByLabelText<HTMLTextAreaElement>(label);
    await userEvent.type(field, "Lieber ein Ableger");
    return field;
  }

  it("US-SOZ-10 · SG-FORM-06 'Abbrechen' asks; 'Weiter bearbeiten' keeps text and focus, 'Eingabe verwerfen' closes with the focus on the opening button", async () => {
    await openFromList(PAGE, "requests");
    const field = await typed();
    await press("Abbrechen");
    await keepEditing(field, "Lieber ein Ableger");
    await press("Abbrechen");
    await discardInput();
    await focused(opener);
    expect(screen.queryByLabelText(label)).toBeNull();
  });

  it("US-SOZ-10 · SG-FORM-06 'Abbrechen' closes at once when nothing was typed, with the focus on the opening button", async () => {
    await openFromList(PAGE, "requests");
    await userEvent.click(await button(opener));
    await press("Abbrechen");
    await focused(opener);
    expect(question()).toBeNull();
  });

  it("US-SOZ-10 · SG-FORM-06 leaving by a tab asks, and a sent text asks nothing", async () => {
    await openFromList(PAGE, "requests");
    const field = await typed();
    const tab = screen.getByRole("link", { name: "Heute" });
    await tapTab();
    await keepEditing(field, "Lieber ein Ableger", tab);
    await press(send);
    await waitFor(() => expect(screen.queryByLabelText(label)).toBeNull());
    await chevron();
    await arrived("/friends/exchange?part=requests");
    expect(question()).toBeNull();
  });
});

describe("US-SOZ-11 · SG-FORM-06 the marker of the handover", () => {
  const ACCEPTED = { status: "accepted" };
  const RECEIPT = "Erhalt bestätigen: Echte Aloe";

  async function typedMarker() {
    await userEvent.click(await button(RECEIPT));
    const field = await screen.findByLabelText<HTMLInputElement>("Kennzeichen");
    await userEvent.type(field, "rot");
    return field;
  }

  beforeEach(() => server(ACCEPTED, ["specimen.marker_required"]));

  it("US-SOZ-11 · SG-FORM-06 leaving the page asks with a typed marker, keeps it, and leaves after a discard", async () => {
    await openFromList(PAGE, "requests");
    const field = await typedMarker();
    const back = screen.getByRole("link", { name: "Zurück zu Tauschbörse" });
    await chevron();
    await keepEditing(field, "rot", back);
    await chevron();
    await discardInput();
    await arrived("/friends/exchange?part=requests");
  });

  it("US-SOZ-11 · SG-FORM-06 an empty marker field leaves at once", async () => {
    await openFromList(PAGE, "requests");
    await userEvent.click(await button(RECEIPT));
    await screen.findByLabelText("Kennzeichen");
    await chevron();
    await arrived("/friends/exchange?part=requests");
    expect(question()).toBeNull();
  });

  it("US-SOZ-11 · SG-FORM-06 a confirmed handover asks nothing", async () => {
    await openFromList(PAGE, "requests");
    await typedMarker();
    await press(RECEIPT);
    await waitFor(() => expect(screen.queryByLabelText("Kennzeichen")).toBeNull());
    await chevron();
    await arrived("/friends/exchange?part=requests");
    expect(question()).toBeNull();
  });
});
