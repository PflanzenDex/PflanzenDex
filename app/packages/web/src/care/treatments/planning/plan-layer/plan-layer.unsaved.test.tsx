// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  closed,
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { PlanLayer } from "./plan-layer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SPECIMENS = [
  { id: "s1", name: "Aloe", location: "Fenster" },
  { id: "s2", name: "Monstera", location: "Balkon" },
];
const TITLE = "Behandlung";
const token = async () => "tok";

let search = "";
function Probe() {
  search = useLocation().search;
  return null;
}

async function open() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init?: RequestInit) =>
      init?.method === "POST"
        ? new Response(JSON.stringify({ treatments: [{ id: "t1", specimenId: "s1" }] }), {
            status: 201,
          })
        : new Response(JSON.stringify({ specimens: SPECIMENS }), { status: 200 }),
    ),
  );
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={["/today?sheet=plan"]}>
        <Probe />
        <LayerHost>
          <PlanLayer api="http://api" token={token} />
        </LayerHost>
      </MemoryRouter>
    </AnnouncerProvider>,
  );
  const dialog = await screen.findByRole("dialog", { name: TITLE });
  const plant = (await within(dialog).findByRole("checkbox", {
    name: /^Aloe/,
  })) as HTMLInputElement;
  return { dialog, plant };
}

/** The reason of the second view, the one typed field of the plan. */
async function typeReason(dialog: HTMLElement) {
  await userEvent.click(within(dialog).getByRole("button", { name: "Termin" }));
  const reason = within(dialog).getByLabelText(/Grund/) as HTMLInputElement;
  await userEvent.type(reason, "Läuse");
  return reason;
}

const cancel = (dialog: HTMLElement) =>
  userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));

describe("US-QS-32 · SG-FORM-06 the plan of a treatment asks before typed input is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a typed reason and Escape ask; Weiter bearbeiten keeps it", async () => {
    const { dialog } = await open();
    const reason = await typeReason(dialog);
    await userEvent.keyboard("{Escape}");
    await keepEditing(reason, "Läuse");
    expect(search).toContain("sheet=plan");
  });

  it("US-QS-32 · SG-FORM-06 a chosen plant and Abbrechen ask; Eingabe verwerfen closes", async () => {
    const { dialog, plant } = await open();
    await userEvent.click(plant);
    await cancel(dialog);
    await discardInput();
    await closed(TITLE);
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · SG-FORM-06 an untouched plan closes without a question", async () => {
    const { dialog } = await open();
    await cancel(dialog);
    await closed(TITLE);
    expect(question()).toBeNull();
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · SG-FORM-06 a saved plan closes without a question", async () => {
    const { dialog, plant } = await open();
    await userEvent.click(plant);
    await typeReason(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Behandlung sichern" }));
    await closed(TITLE);
    expect(search).not.toContain("sheet=");
  });
});
