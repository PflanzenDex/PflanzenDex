// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import {
  closed,
  discardInput,
  keepEditing,
} from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { NoFreePot } from "./pot-step";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TITLE = "Topf erfassen";

async function open() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ id: "p1" }), { status: 201 })),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <NoFreePot
          access={{ api: "http://api", token: async () => "tok" }}
          specimenId="e1"
          onSaved={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const opener = screen.getByRole("button", { name: TITLE });
  await userEvent.click(opener);
  const sheet = await screen.findByRole("dialog", { name: TITLE });
  const name = within(sheet).getByLabelText("Name") as HTMLInputElement;
  return { sheet, name, opener };
}

describe("US-QS-32 · SG-FORM-06 the sheet of a new pot asks before typed input is dropped", () => {
  it("US-QS-32 · SG-FORM-06 a typed name and Escape ask; Weiter bearbeiten keeps it", async () => {
    const { name } = await open();
    await userEvent.type(name, "Terrakotta");
    await userEvent.keyboard("{Escape}");
    await keepEditing(name, "Terrakotta");
  });

  it("US-QS-32 · SG-FORM-06 Eingabe verwerfen closes and drops the input: the sheet opens empty", async () => {
    const { sheet, name, opener } = await open();
    await userEvent.type(name, "Terrakotta");
    await userEvent.click(within(sheet).getByRole("button", { name: "Abbrechen" }));
    await discardInput();
    await closed(TITLE);
    await userEvent.click(opener);
    const again = await screen.findByRole("dialog", { name: TITLE });
    expect((within(again).getByLabelText("Name") as HTMLInputElement).value).toBe("");
  });

  it("US-QS-32 · SG-FORM-06 an untouched sheet closes without a question", async () => {
    await open();
    await userEvent.keyboard("{Escape}");
    await closed(TITLE);
  });

  it("US-QS-32 · SG-FORM-06 a saved pot closes the sheet without a question", async () => {
    const { sheet, name } = await open();
    await userEvent.type(name, "Terrakotta");
    await userEvent.click(within(sheet).getByRole("button", { name: "Topf sichern" }));
    await closed(TITLE);
  });
});
