// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import {
  closed,
  discardInput,
  keepEditing,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { PlantLeaves } from "./plant-leaves";

const TITLE = "Neues Blatt festhalten";
const token = async () => "tok";
const view = { specimenId: "e1", keeperOff: false, count: 0, comparison: null, leaves: [] };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

async function openForm() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_url, init) =>
      Response.json(init?.method === "POST" ? { id: "l1" } : view, {
        status: init?.method === "POST" ? 201 : 200,
      }),
    ),
  );
  render(
    <MemoryRouter>
      <FeaturesProvider features={{ leaf_log: true }}>
        <PlantLeaves api="http://api" token={token} specimenId="e1" />
      </FeaturesProvider>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Mit Details" }));
  return reopened();
}

async function reopened() {
  const dialog = await screen.findByRole("dialog", { name: TITLE });
  return { dialog, note: within(dialog).getByLabelText<HTMLTextAreaElement>(/^Notiz/) };
}

const openAgain = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Mit Details" }));
  return reopened();
};

describe("US-QS-32 · SG-FORM-06 the sheet of a new leaf asks before typed input is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a typed note and Escape ask; Weiter bearbeiten keeps it", async () => {
    const { note } = await openForm();
    await userEvent.type(note, "hellgrün");
    await userEvent.keyboard("{Escape}");
    await keepEditing(note, "hellgrün");
  });

  it("US-QS-32 · SG-FORM-06 the close control asks; Eingabe verwerfen closes and drops the input", async () => {
    setViewportWidth(1024);
    const { dialog, note } = await openForm();
    await userEvent.type(note, "hellgrün");
    await userEvent.click(within(dialog).getByRole("button", { name: "Schließen" }));
    await discardInput();
    await closed(TITLE);
    expect((await openAgain()).note.value).toBe("");
  });

  it("US-QS-32 · SG-FORM-06 an untouched leaf closes without a question", async () => {
    await openForm();
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
  });

  it("US-QS-32 · SG-FORM-06 a saved leaf closes without a question and the next one starts empty", async () => {
    const { dialog, note } = await openForm();
    await userEvent.type(note, "hellgrün");
    await userEvent.click(within(dialog).getByRole("button", { name: "Blatt sichern" }));
    await closed(TITLE);
    const next = await openAgain();
    expect(next.note.value).toBe("");
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
  });
});
