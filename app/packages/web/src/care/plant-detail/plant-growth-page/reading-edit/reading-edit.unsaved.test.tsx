// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import {
  closed,
  discardInput,
  keepEditing,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { PlantGrowthPage } from "../plant-growth-page";

const TITLE = "Messung";
const reading = {
  id: "m2",
  specimenId: "e1",
  date: "2026-11-13",
  value: 26,
  quality: "healthy",
  note: null,
  ratedBy: "keeper",
  photo: null,
};
const view = {
  specimenId: "e1",
  status: "plant",
  growthMeasure: "height",
  etiolationSigns: null,
  measurements: [reading],
  last: reading,
  lastRating: "healthy",
  growth: { count: 1, ratePerYear: null, trend: null, signal: null },
};
const token = async () => "tok";

beforeEach(() => setViewportWidth(1024));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openForm() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_url, init) =>
      Response.json(init?.method === "PUT" ? { ...reading, value: 265 } : view),
    ),
  );
  render(
    <AnnouncerProvider>
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <PlantGrowthPage api="http://api" token={token} specimenId="e1" />
        </MemoryRouter>
      </QueryClientProvider>
    </AnnouncerProvider>,
  );
  const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
  await userEvent.click(within(list).getByRole("button", { name: /^26\u00a0cm/ }));
  const actions = await screen.findByRole("dialog");
  await userEvent.click(within(actions).getByRole("button", { name: "Bearbeiten" }));
  const dialog = await screen.findByRole("dialog", { name: TITLE });
  return { dialog, value: within(dialog).getByLabelText<HTMLInputElement>("Messwert") };
}

const cancel = (dialog: HTMLElement) =>
  userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));

describe("US-QS-32 · SG-FORM-06 the sheet of a reading asks before a correction is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a changed value and Escape ask; Weiter bearbeiten keeps it", async () => {
    const { value } = await openForm();
    await userEvent.type(value, "5");
    await userEvent.keyboard("{Escape}");
    await keepEditing(value, "265");
  });

  it("US-QS-32 · SG-FORM-06 a changed value and Abbrechen ask; Eingabe verwerfen closes", async () => {
    const { dialog, value } = await openForm();
    await userEvent.type(value, "5");
    await cancel(dialog);
    await discardInput();
    await closed(TITLE);
  });

  it("US-QS-32 · SG-FORM-06 an unchanged reading closes without a question", async () => {
    const { dialog } = await openForm();
    await cancel(dialog);
    await closed(TITLE);
  });

  it("US-QS-32 · SG-FORM-06 a saved correction closes the sheet without a question", async () => {
    const { dialog, value } = await openForm();
    await userEvent.type(value, "5");
    await userEvent.click(within(dialog).getByRole("button", { name: "Messung sichern" }));
    await closed(TITLE);
  });
});
