// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  closed,
  discardInput,
  keepEditing,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CareRhythmSection } from "../care-rhythm";

const TITLE = "Urlaub eintragen";
const rhythm = {
  calmMode: false,
  weeks: [{ start: "2026-01-01", state: "none" }],
  currentRun: 2,
  longestRun: 5,
  openTasks: 0,
  hasTasks: true,
  pauses: [],
};
const token = async () => "tok";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

let search = "";
function Probe() {
  search = useLocation().search;
  return null;
}

async function open() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_url, init) =>
      Response.json(init?.method === "POST" ? { id: "p1" } : rhythm, {
        status: init?.method === "POST" ? 201 : 200,
      }),
    ),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={["/?sheet=pause"]}>
        <Probe />
        <AnnouncerProvider>
          <LayerHost>
            <CareRhythmSection api="http://api" token={token} />
          </LayerHost>
        </AnnouncerProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const dialog = await screen.findByRole("dialog", { name: TITLE });
  return {
    dialog,
    from: within(dialog).getByLabelText<HTMLInputElement>("Von"),
    until: within(dialog).getByLabelText<HTMLInputElement>("Bis einschließlich"),
  };
}

const type = async (field: HTMLInputElement, text: string) => {
  await userEvent.clear(field);
  await userEvent.type(field, text);
};

describe("US-QS-32 · SG-FORM-06 the vacation sheet asks before changed days are dropped", () => {
  it("US-QS-32 · SG-FORM-06 a changed first day and Escape ask; Weiter bearbeiten keeps it", async () => {
    const { from } = await open();
    await type(from, "01.02.2030");
    await userEvent.keyboard("{Escape}");
    await keepEditing(from, "01.02.2030");
    expect(search).toContain("sheet=pause");
  });

  it("US-QS-32 · SG-FORM-06 the close control asks for a changed last day; Eingabe verwerfen closes", async () => {
    setViewportWidth(1024);
    const { dialog, until } = await open();
    await type(until, "05.02.2030");
    await userEvent.click(within(dialog).getByRole("button", { name: "Schließen" }));
    await discardInput();
    await closed(TITLE);
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · SG-FORM-06 the prefilled days of today close without a question", async () => {
    await open();
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · SG-FORM-06 an entered vacation resets the days, so the sheet closes without a question", async () => {
    const { dialog, from, until } = await open();
    const today = from.value;
    await type(until, "05.02.2030");
    await type(from, "01.02.2030");
    await userEvent.click(within(dialog).getByRole("button", { name: TITLE }));
    await waitFor(() => expect(from.value).toBe(today));
    expect(until.value).toBe(today);
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
  });
});
