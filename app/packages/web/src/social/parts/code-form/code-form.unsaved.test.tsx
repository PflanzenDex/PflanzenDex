// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LayerOpener, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  closed,
  discardInput,
  keepEditing,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import {
  forgetFriendCode,
  keepFriendLink,
  keptFriendCode,
  startFriendLink,
} from "@/shared/platform/browser/friend-link";
import { AddFriendLayer } from "../../pages/friends-page/friend-layers/add-friend-layer/add-friend-layer";

const TITLE = "Freund hinzufügen";
const KEPT = "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01";
const token = async () => "tok";

let search = "";
function Friends() {
  search = useLocation().search;
  // The friends page closes the layer of a sent request itself (US-SOZ-02 SR-7).
  const add = useLayer("add");
  return (
    <>
      <LayerOpener id="add">{TITLE}</LayerOpener>
      <AddFriendLayer
        api="http://api"
        token={token}
        onWritten={() => undefined}
        onSent={() => add.closeLayer()}
      />
    </>
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  forgetFriendCode();
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () =>
      Response.json(
        { id: "r1", otherName: "Anna", direction: "sent", status: "requested" },
        { status: 201 },
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  forgetFriendCode();
});

const keepLink = () => {
  window.history.replaceState(null, "", "/friends#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
  keepFriendLink();
};

async function reopen() {
  await userEvent.click(screen.getByRole("button", { name: TITLE }));
  const dialog = await screen.findByRole("dialog", { name: TITLE });
  const tab = within(dialog).getByRole("tab", { name: "Code eingeben" });
  if (tab.getAttribute("aria-selected") !== "true") await userEvent.click(tab);
  return { dialog, field: await field() };
}

async function open() {
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={["/friends"]}>
        <Friends />
      </MemoryRouter>
    </AnnouncerProvider>,
  );
  return reopen();
}

const field = () => screen.findByLabelText<HTMLInputElement>("Freundescode");

describe("US-QS-32 · SG-FORM-06 the sheet 'Freund hinzufügen' asks before a typed code is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a typed code and Escape ask; Weiter bearbeiten keeps it", async () => {
    const { field } = await open();
    await userEvent.type(field, "1234-5678");
    await userEvent.keyboard("{Escape}");
    await keepEditing(field, "1234-5678");
    expect(search).toContain("sheet=add");
  });

  it("US-QS-32 · SG-FORM-06 Eingabe verwerfen closes and drops the typed code", async () => {
    const { field: typed } = await open();
    await userEvent.type(typed, "1234-5678");
    await userEvent.keyboard("{Escape}");
    await discardInput();
    await closed(TITLE);
    expect(search).not.toContain("sheet=");
    const { field: again } = await reopen();
    expect(again.value).toBe("");
  });

  it("US-QS-32 · SG-FORM-06 a code kept from a link, untouched, closes without a question and stays kept", async () => {
    keepLink();
    const { field } = await open();
    expect(field.value).toBe(KEPT);
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
    expect(keptFriendCode()).toBe(KEPT);
  });

  it("US-QS-32 · SG-FORM-06 a code that a later link put into the field closes without a question", async () => {
    const stop = startFriendLink();
    try {
      const { field } = await open();
      window.history.replaceState(null, "", "/friends");
      window.location.hash = "friend-code=ABCDEFGHJKMNPQRSTVWXYZ01";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      await waitFor(() => expect(field.value).toBe(KEPT));
      await userEvent.keyboard("{Escape}");
      await closed(TITLE);
    } finally {
      stop();
    }
  });

  it("US-QS-32 · SG-FORM-06 a changed kept code asks", async () => {
    keepLink();
    const { field } = await open();
    await userEvent.type(field, "X");
    await userEvent.keyboard("{Escape}");
    await keepEditing(field, `${KEPT}X`);
  });

  it("US-QS-32 · SG-FORM-06 a sent code closes the sheet without a question", async () => {
    const { dialog, field } = await open();
    await userEvent.type(field, "1234-5678");
    await userEvent.click(within(dialog).getByRole("button", { name: "Anfrage senden" }));
    await closed(TITLE);
    await waitFor(() => expect(search).not.toContain("sheet="));
  });
});
