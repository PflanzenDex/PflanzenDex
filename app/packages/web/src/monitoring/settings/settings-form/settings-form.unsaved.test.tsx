// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  closed,
  discardInput,
  keepEditing,
  question,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RemindersSection } from "../../reminders-section/reminders-section";

const TIMES = "Wann erinnern?";
const PAUSES = "Erinnerungen aussetzen";
const SAVED = {
  sendTime: "08:00",
  quietFrom: null,
  quietTo: null,
  paused: {},
  measurementDays: 30,
};
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

let search = "";
function Probe() {
  search = useLocation().search;
  return null;
}

async function open(part: "times" | "pauses", title: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_url, init) =>
      response(200, init?.method === "PUT" ? JSON.parse(String(init.body)) : SAVED),
    ),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={[`/?sheet=${part}`]}>
        <Probe />
        <AnnouncerProvider>
          <LayerHost>
            <RemindersSection api="http://api" token={token} />
          </LayerHost>
        </AnnouncerProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const dialog = await screen.findByRole("dialog", { name: title });
  await within(dialog).findByRole("button", { name: /sichern/i });
  return dialog;
}

const cancel = (dialog: HTMLElement) =>
  userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));
const input = (dialog: HTMLElement, label: string) =>
  within(dialog).getByLabelText<HTMLInputElement>(label);

describe("US-QS-32 · SG-FORM-06 the reminder times ask before a change is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a changed number of days and Escape ask; Weiter bearbeiten keeps it", async () => {
    const dialog = await open("times", TIMES);
    const days = input(dialog, "Messung überfällig nach");
    await userEvent.type(days, "0");
    await userEvent.keyboard("{Escape}");
    await keepEditing(days, "300");
    expect(search).toContain("sheet=times");
  });

  it("US-QS-32 · SG-FORM-06 a changed quiet hour and Abbrechen ask; Eingabe verwerfen closes", async () => {
    const dialog = await open("times", TIMES);
    await userEvent.type(input(dialog, "Von (optional)"), "22:00");
    await cancel(dialog);
    await discardInput();
    await closed(TIMES);
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · SG-FORM-06 unchanged times close without a question, also after typing the saved value again", async () => {
    const dialog = await open("times", TIMES);
    const days = input(dialog, "Messung überfällig nach");
    await userEvent.type(days, "0");
    await userEvent.type(days, "{Backspace}");
    await cancel(dialog);
    await closed(TIMES);
  });

  it("US-QS-32 · SG-FORM-06 saved times close the sheet without a question", async () => {
    const dialog = await open("times", TIMES);
    await userEvent.type(input(dialog, "Messung überfällig nach"), "0");
    await userEvent.click(within(dialog).getByRole("button", { name: "Erinnerungen sichern" }));
    await closed(TIMES);
    expect(search).not.toContain("sheet=");
  });
});

describe("US-QS-32 · SG-FORM-06 the pauses ask before a change is dropped", () => {
  const week = (dialog: HTMLElement) =>
    userEvent.click(
      within(dialog).getAllByRole("button", { name: /eine Woche pausieren$/ })[0] as HTMLElement,
    );

  it("US-QS-32 · SG-FORM-06 a new pause and Escape ask; Weiter bearbeiten keeps it", async () => {
    const dialog = await open("pauses", PAUSES);
    await week(dialog);
    await userEvent.keyboard("{Escape}");
    const ask = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await userEvent.click(within(ask).getByRole("button", { name: "Weiter bearbeiten" }));
    expect(within(dialog).getAllByRole("button", { name: /Pause beenden$/ })).toHaveLength(1);
    expect(question()).toBeNull();
    expect(search).toContain("sheet=pauses");
  });

  it("US-QS-32 · SG-FORM-06 a new pause and Abbrechen ask; Eingabe verwerfen closes", async () => {
    const dialog = await open("pauses", PAUSES);
    await week(dialog);
    await cancel(dialog);
    await discardInput();
    await closed(PAUSES);
    expect(search).not.toContain("sheet=");
  });

  it("US-QS-32 · SG-FORM-06 a pause that is set and ended again closes without a question", async () => {
    const dialog = await open("pauses", PAUSES);
    await week(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: /Pause beenden$/ }));
    await cancel(dialog);
    await closed(PAUSES);
  });

  it("US-QS-32 · SG-FORM-06 saved pauses close the sheet without a question", async () => {
    const dialog = await open("pauses", PAUSES);
    await week(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Pausen sichern" }));
    await closed(PAUSES);
    expect(search).not.toContain("sheet=");
  });
});
