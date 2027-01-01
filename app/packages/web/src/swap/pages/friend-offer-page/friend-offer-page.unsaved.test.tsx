// @vitest-environment jsdom
// SG-FORM-06, US-SOZ-09 (issue 3511): the request of a friend's offer never drops what was typed without a question, by its
// cancel, by the chevron, by system Back or by a tab.
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { goOfflineSignedIn } from "@/shared/testing/network-state";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  arrived,
  chevron,
  openDirectly,
  openFromList,
  systemBack,
  WAYS,
} from "../entry-page/entry-page.test-helpers";
import { OfferPage } from "../offer-page/offer-page";
import { FriendOfferPage } from "./friend-offer-page";

const API = "http://api";
const token = async () => "tok";
const offer = (requested: boolean) => ({
  ownerName: "Ben",
  offerId: "o1",
  specimenId: "s9",
  type: "cutting",
  mode: "swap",
  wish: "Ein Ableger",
  note: "Gut bewurzelt",
  offeredAt: "2026-10-08T10:00:00.000Z",
  photosShared: false,
  specimenName: "Aloe Ableger",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  health: { treatmentOpen: false, lastTreated: null },
  phase: "growth",
  lack: false,
  onWishlist: false,
  requested,
});

function server() {
  let requested = false;
  const posts: unknown[] = [];
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        requested = true;
        return answer({ swapId: "sw1" }, 201);
      }
      if (path === "/exchange/offers") return answer({ offers: [offer(requested)] });
      if (path === "/offers") return answer({ offers: [] });
      if (path === "/specimens")
        return answer({ specimens: [{ id: "m1", name: "Mein Haworthia", status: "plant" }] });
      if (path === "/sharing") return answer({ shared: [{ specimenId: "m1" }] });
      return answer({}, 404);
    }),
  );
  return posts;
}

const PAGE = {
  path: "/friends/exchange/friend-offers/o1",
  route: "/friends/exchange/friend-offers/:id",
  page: <FriendOfferPage api={API} token={token} offerId="o1" />,
};
const REQUEST = "Pflanze anfragen";
const requestButton = () => screen.findByRole("button", { name: REQUEST });
const textField = () => screen.findByLabelText<HTMLTextAreaElement>(/Was bietest du an/);
const cancel = () => userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));

/** The request open with text typed. */
async function typed(text = "Ein Steckling") {
  await userEvent.click(await requestButton());
  const field = await textField();
  await userEvent.type(field, text);
  return field;
}

beforeEach(() => {
  setViewportWidth(360);
  server();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-SOZ-09 · SG-FORM-06 'Abbrechen' of the request of a friend's offer", () => {
  it("US-SOZ-09 · SG-FORM-06 asks with typed text; 'Weiter bearbeiten' keeps text and focus, 'Eingabe verwerfen' closes with the focus on 'Pflanze anfragen'", async () => {
    await openFromList(PAGE, "friends");
    const field = await typed();
    await cancel();
    await keepEditing(field, "Ein Steckling");
    await cancel();
    await discardInput();
    const button = await requestButton();
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("US-SOZ-09 · SG-FORM-06 a chosen own plant counts as input", async () => {
    await openFromList(PAGE, "friends");
    await userEvent.click(await requestButton());
    await userEvent.selectOptions(await screen.findByLabelText(/Eigene Pflanze/), "m1");
    await cancel();
    await discardInput();
    expect(await requestButton()).toBeTruthy();
  });

  it("US-SOZ-09 · SG-FORM-06 an untouched request closes at once, with the focus on 'Pflanze anfragen'", async () => {
    await openFromList(PAGE, "friends");
    await userEvent.click(await requestButton());
    await textField();
    await cancel();
    const button = await requestButton();
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(question()).toBeNull();
  });

  it("US-SOZ-09 · SG-FORM-06 a sent request asks nothing, also when the page is left afterwards", async () => {
    await openFromList(PAGE, "friends");
    await typed();
    await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
    await screen.findByText("Angefragt");
    expect(question()).toBeNull();
    await chevron();
    await arrived("/friends/exchange?part=friends");
    expect(question()).toBeNull();
  });
});

describe("US-QS-10 · US-SOZ-09 · SG-FORM-06 a request that waits offline is entered input", () => {
  afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    await drainOutbox();
  });

  it("US-QS-10 · US-SOZ-09 · SG-FORM-06 the waiting request asks nothing when the page is left", async () => {
    await openFromList(PAGE, "friends");
    await typed();
    goOfflineSignedIn();
    await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
    await screen.findAllByText(/Wird gesendet, sobald du wieder online bist/);
    await chevron();
    await arrived("/friends/exchange?part=friends");
    expect(question()).toBeNull();
  });
});

describe.each(WAYS)("US-SOZ-09 · SG-FORM-06 the page of a friend's offer left by $way", (way) => {
  it("US-SOZ-09 · SG-FORM-06 asks with typed text, keeps it, and leaves after a discard", async () => {
    await openFromList(PAGE, "friends");
    const field = await typed();
    // Found before the question: the page behind an open dialog is hidden from the accessibility tree.
    const held = way.held?.() ?? field;
    await way.leave();
    await keepEditing(field, "Ein Steckling", held);
    await arrived(PAGE.path);
    await way.leave();
    await discardInput();
    await arrived(way.to("friends"));
  });
});

describe("US-SOZ-09 · SG-FORM-06 the page of a friend's offer opened by its address", () => {
  it("US-SOZ-09 · SG-FORM-06 the typed text survives the list stacked below, and system Back asks", async () => {
    openDirectly(PAGE);
    const field = await typed();
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe("Ein Steckling");
    await systemBack();
    await keepEditing(field, "Ein Steckling");
    await systemBack();
    await discardInput();
    await arrived("/friends/exchange?part=friends");
  });
});

describe("US-SOZ-09 · SG-FORM-06 a page of the exchange with nothing typed", () => {
  it("US-SOZ-09 · SG-FORM-06 the chevron of a friend's offer leads back at once", async () => {
    await openFromList(PAGE, "friends");
    await userEvent.click(await requestButton());
    await textField();
    await chevron();
    await arrived("/friends/exchange?part=friends");
    expect(question()).toBeNull();
  });

  it("US-SOZ-08 · SG-FORM-06 the chevron of my own offer, which has no form, leads back at once", async () => {
    await openFromList(
      {
        path: "/friends/exchange/offers/o1",
        route: "/friends/exchange/offers/:id",
        page: <OfferPage api={API} token={token} offerId="o1" />,
      },
      "friends",
    );
    await screen.findByText(/nicht mehr/);
    await chevron();
    await arrived("/friends/exchange?part=friends");
    expect(question()).toBeNull();
  });
});
