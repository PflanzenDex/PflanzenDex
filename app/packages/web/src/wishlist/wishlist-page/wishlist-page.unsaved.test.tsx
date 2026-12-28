// @vitest-environment jsdom
// US-QS-32 · US-QS-10 · SG-FORM-06 (issue 3365): a new wish that waits offline is entered input, and its delivery leaves
// alone what the keeper does by then.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closed } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { goOfflineSignedIn, goOnline } from "@/shared/testing/network-state";
import { releaseSheetExits } from "@/shared/testing/sheet-exit";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import { WishlistPage } from "./wishlist-page";
import { candidate, fakeServer, list, response, token } from "./wishlist-page.test-helpers";

const TITLE = "Neuer Wunsch";

afterEach(async () => {
  releaseSheetExits();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await drainOutbox();
});

let address = "";
function Probe() {
  const { pathname, search } = useLocation();
  address = `${pathname}${search}`;
  return null;
}

let fetchFn: ReturnType<typeof fakeServer>;

/** The sheet as the keeper opens it: the "+" of the bar waits inactive until the list is read. */
async function open() {
  const opener = () => screen.getByRole("button", { name: "Wunsch erfassen" });
  await waitFor(() => expect(opener()).toHaveProperty("disabled", false));
  await userEvent.click(opener());
  return screen.findByRole("dialog", { name: TITLE });
}

async function show() {
  fetchFn = fakeServer(list([candidate()]), () => response(201, { wish: { id: "w2" } }));
  // A step before the page, so a second step back would show.
  render(
    <MemoryRouter initialEntries={["/before", "/"]} initialIndex={1}>
      <Probe />
      <AnnouncerProvider>
        <WishlistPage api="http://api" token={token} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );
  return open();
}

async function saveOffline(dialog: HTMLElement) {
  await userEvent.type(within(dialog).getByLabelText("Art suchen"), "Epi");
  await userEvent.click(await within(dialog).findByRole("button", { name: /Epipremnum aureum/ }));
  goOfflineSignedIn();
  await userEvent.click(within(dialog).getByRole("button", { name: "Wunsch sichern" }));
  await screen.findAllByText(/Wird gesendet, sobald du wieder online bist/);
}

/** The connection is back: waits until the waiting wish is delivered and said. */
async function deliver() {
  goOnline();
  await waitFor(() =>
    expect(fetchFn.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true),
  );
  await screen.findAllByText(/„Efeutute.*“ gesichert/);
  await new Promise((done) => setTimeout(done, 50));
}

/** Chooses another target zone in the sheet and gives the field back. */
async function chooseZone(dialog: HTMLElement) {
  const zone = within(dialog).getByLabelText<HTMLSelectElement>("Ziel-Lichtzone (optional)");
  await userEvent.selectOptions(zone, "z2");
  return zone;
}

const escape = async () => {
  await userEvent.keyboard("{Escape}");
  await closed(TITLE);
};

describe("US-QS-32 · US-QS-10 the sheet of a new wish with a waiting save", () => {
  it("US-QS-32 · US-QS-10 closes without a question while the save waits", async () => {
    await saveOffline(await show());
    await escape();
    expect(address).toBe("/");
  });

  it("US-QS-32 · US-QS-10 opened again before the delivery, stays with its input", async () => {
    await saveOffline(await show());
    await escape();
    const zone = await chooseZone(await open());
    await deliver();
    expect(address).toContain("sheet=new-wish");
    expect(zone.isConnected).toBe(true);
    expect(zone.value).toBe("z2");
  });

  it("US-QS-32 · US-QS-10 input changed after the save keeps the sheet at the delivery", async () => {
    const dialog = await show();
    await saveOffline(dialog);
    const zone = await chooseZone(dialog);
    await deliver();
    expect(address).toContain("sheet=new-wish");
    expect(zone.isConnected).toBe(true);
    expect(zone.value).toBe("z2");
  });

  it("US-QS-32 · US-QS-10 left open with the sent input, closes at the delivery", async () => {
    await saveOffline(await show());
    await deliver();
    await closed(TITLE);
    expect(address).toBe("/");
  });

  it("US-QS-32 · US-QS-10 the delivery after the sheet was closed takes no step back", async () => {
    await saveOffline(await show());
    await escape();
    await deliver();
    expect(address).toBe("/");
  });
});
