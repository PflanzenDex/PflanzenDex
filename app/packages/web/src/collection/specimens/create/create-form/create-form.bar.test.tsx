// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Species } from "@pflanzendex/core";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiError } from "@/shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost, LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ADD_PLANT_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { CreateForm } from "./create-form";

// US-QS-32 (SG-SHEET-04, SG-SHEET-09): the long form "Pflanze anlegen" is the content of the create sheet. It has its actions in
// the top bar of the sheet like every other form: "Abbrechen" at the leading edge, the title between, "Anlegen" at the trailing edge.
const species = { id: "a1", latinName: "Dracaena trifasciata", germanName: "Bogenhanf" } as Species;

let address = "";
function Probe() {
  const location = useLocation();
  address = location.pathname + location.search;
  return null;
}

beforeEach(() => setViewportWidth(360));
afterEach(cleanup);

function show(
  props: { onSend?: () => Promise<ApiError | null>; onDismissRefusal?: () => void } = {},
) {
  const onSend = props.onSend ?? vi.fn(async () => null);
  render(
    <MemoryRouter initialEntries={["/collection?view=plants", ADD_PLANT_ADDRESS]} initialIndex={1}>
      <Probe />
      <LayerHost>
        <LayerSheet id="new-plant" title="Pflanze anlegen" fullHeight>
          <CreateForm
            species={species}
            siblings={[]}
            locations={[]}
            zones={{ items: [], failed: false }}
            onSend={onSend}
            {...(props.onDismissRefusal ? { onDismissRefusal: props.onDismissRefusal } : {})}
          />
        </LayerSheet>
      </LayerHost>
    </MemoryRouter>,
  );
  return { onSend };
}

/** The container of the form: a sheet below 1024 px (a dialog), a pane beside the list from 1024 px. */
const sheet = (width = 360) =>
  width >= 1024
    ? screen.findByRole("complementary", { name: "Pflanze anlegen" })
    : screen.findByRole("dialog", { name: "Pflanze anlegen" });
const follows = (a: Element, b: Element) =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe("US-QS-32 · SG-SHEET-04 the create form shows Abbrechen and Anlegen in the top bar of its sheet", () => {
  it.each([360, 768, 1280])(
    "US-QS-32 at %i px Abbrechen leads, the title stands between, Anlegen trails, in one bar, and Anlegen still sends the form",
    async (width) => {
      setViewportWidth(width);
      const { onSend } = show();
      const dialog = await sheet(width);
      const bar = dialog.querySelector("[data-top-bar]") as HTMLElement;
      const cancel = await within(bar).findByRole("button", { name: "Abbrechen" });
      const save = within(bar).getByRole("button", { name: "Anlegen" });
      const title = within(bar).getByRole("heading", { name: "Pflanze anlegen" });
      expect(cancel.closest("[data-top-bar-leading]")).not.toBeNull();
      expect(save.closest("[data-top-bar-trailing]")).not.toBeNull();
      expect(follows(cancel, title) && follows(title, save)).toBe(true);
      // One pair, no row after the last field, no second close control.
      expect(screen.getAllByRole("button", { name: "Abbrechen" })).toHaveLength(1);
      expect(screen.getAllByRole("button", { name: "Anlegen" })).toHaveLength(1);
      expect(dialog.querySelector("form [data-form-bar]")).toBeNull();
      expect(within(dialog).queryByRole("button", { name: "Schließen" })).toBeNull();
      await userEvent.click(save);
      expect(onSend).toHaveBeenCalledOnce();
    },
  );

  it("US-QS-32 the sheet has one title, the species stays as the subject line in the content, 16 px semibold (SG-HEAD-01)", async () => {
    show();
    const dialog = await sheet();
    expect(within(dialog).getAllByRole("heading", { name: "Pflanze anlegen" })).toHaveLength(1);
    const subject = within(dialog).getByText(/^Art:/, { selector: "p" });
    expect(subject.textContent).toBe("Art: Dracaena trifasciata (Bogenhanf)");
    expect(subject.className).toContain("font-semibold");
    expect(dialog.querySelector("[data-top-bar]")?.contains(subject)).toBe(false);
    // The form has a name of its own, so the region is not anonymous (SG-FORM-01).
    expect(within(dialog).getByRole("form", { name: "Pflanze anlegen" })).toBeTruthy();
  });

  it("US-QS-32 · SG-FORM-06 Abbrechen without input closes the sheet at once and sends nothing", async () => {
    const { onSend } = show();
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Pflanze anlegen" })).toBeNull(),
    );
    expect(address).not.toContain("sheet=new-plant");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-FORM-06 with typed input Abbrechen asks 'Eingabe verwerfen?' first, and the form keeps its input until it is discarded", async () => {
    show();
    const dialog = await sheet();
    const marker = within(dialog).getByLabelText("Kennzeichen (optional)") as HTMLInputElement;
    await userEvent.type(marker, "rot");
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    const question = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    expect(address).toContain("sheet=new-plant");
    await userEvent.click(within(question).getByRole("button", { name: "Eingabe verwerfen" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Pflanze anlegen" })).toBeNull(),
    );
    expect(address).not.toContain("sheet=new-plant");
  });
});

describe("US-QS-03 · a key conflict of the create form names the saved plant", () => {
  it("US-QS-03 the conflict names the saved plant, its one control frees the key, and editing a field keeps the banner until then", async () => {
    const onDismissRefusal = vi.fn();
    const conflict: ApiError = {
      code: "idempotency.key_conflict",
      text: "x",
      conflictText: "Gesichert ist: Monstera. Deine Änderung ist noch nicht gesichert.",
    };
    show({ onSend: vi.fn(async () => conflict), onDismissRefusal });
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    expect(
      await screen.findByText("Gesichert ist: Monstera. Deine Änderung ist noch nicht gesichert."),
    ).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Kennzeichen (optional)"), "x");
    expect(screen.getByText(/Gesichert ist: Monstera/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    expect(onDismissRefusal).toHaveBeenCalledOnce();
    expect(screen.queryByText(/Gesichert ist:/)).toBeNull();
  });
});
