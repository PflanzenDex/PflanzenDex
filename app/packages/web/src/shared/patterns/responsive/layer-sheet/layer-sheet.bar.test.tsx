// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { FormBar } from "@/shared/ui/form-bar";
import { LayerHost, LayerOpener, LayerSheet, useUnsavedInput } from "./layer-sheet";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});

afterEach(cleanup);

let search = "";
function Probe() {
  search = useLocation().search;
  return null;
}

/** A form in a layer with the bar of its actions, and typed input that it reports to the layer (US-QS-32). */
function NoteForm() {
  const [text, setText] = useState("");
  useUnsavedInput(text !== "");
  return (
    <form id="note-form" aria-label="Notiz erfassen" onSubmit={(event) => event.preventDefault()}>
      <label>
        Text
        <input value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <FormBar formId="note-form">Sichern</FormBar>
    </form>
  );
}

function renderLayer() {
  return render(
    <MemoryRouter initialEntries={["/start"]}>
      <Probe />
      <LayerHost>
        <LayerOpener id="notiz">Notiz</LayerOpener>
        <LayerSheet id="notiz" title="Notiz">
          <NoteForm />
        </LayerSheet>
      </LayerHost>
    </MemoryRouter>,
  );
}

const QUESTION = { name: "Eingabe verwerfen?" };

async function open() {
  await userEvent.click(screen.getByRole("button", { name: "Notiz" }));
  return screen.findByRole("dialog", { name: "Notiz" });
}

describe("US-QS-32 · SG-FORM-06 Abbrechen of the bar leaves the layer the way its close does", () => {
  it("US-QS-32 Abbrechen with typed input asks Eingabe verwerfen? and keeps the layer and the input until the person decides", async () => {
    setViewportWidth(360);
    renderLayer();
    const sheet = await open();
    await userEvent.type(within(sheet).getByLabelText("Text"), "Basilikum");
    await userEvent.click(await within(sheet).findByRole("button", { name: "Abbrechen" }));
    const question = await screen.findByRole("dialog", QUESTION);
    expect(search).toContain("sheet=notiz");
    await userEvent.click(within(question).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() => expect(screen.queryByRole("dialog", QUESTION)).toBeNull());
    expect((screen.getByLabelText("Text") as HTMLInputElement).value).toBe("Basilikum");
    await userEvent.click(within(sheet).getByRole("button", { name: "Abbrechen" }));
    await userEvent.click(
      within(await screen.findByRole("dialog", QUESTION)).getByRole("button", {
        name: "Eingabe verwerfen",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notiz" })).toBeNull());
    expect(search).toBe("");
  });

  it("US-QS-32 Abbrechen without typed input closes the layer at once and asks nothing", async () => {
    setViewportWidth(360);
    renderLayer();
    const sheet = await open();
    await userEvent.click(await within(sheet).findByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notiz" })).toBeNull());
    expect(screen.queryByRole("dialog", QUESTION)).toBeNull();
    expect(search).toBe("");
  });

  it("US-QS-32 · SG-SHEET-04 from 1024 px the centred dialog has the same top bar: Abbrechen, the title and the confirming action above the content, and Abbrechen asks as well", async () => {
    setViewportWidth(1280);
    renderLayer();
    await userEvent.click(screen.getByRole("button", { name: "Notiz" }));
    const dialog = await screen.findByRole("dialog", { name: "Notiz" });
    const cancel = within(dialog).getByRole("button", { name: "Abbrechen" });
    const save = within(dialog).getByRole("button", { name: "Sichern" });
    const title = within(dialog).getByRole("heading", { name: "Notiz" });
    const bar = dialog.querySelector("[data-top-bar]") as HTMLElement;
    expect(bar.contains(cancel) && bar.contains(title) && bar.contains(save)).toBe(true);
    expect(cancel.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(title.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // The bar is the dialog's own, a sibling of the layer body above it: it never scrolls away with the fields, and nothing is pinned under them.
    const field = within(dialog).getByLabelText("Text");
    const region = field.closest("[data-scroll-region]") as HTMLElement;
    expect(region.contains(bar)).toBe(false);
    expect(bar.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(dialog.querySelector("[data-layer-bar]")).toBeNull();
    expect(within(dialog).getAllByRole("button", { name: "Abbrechen" })).toHaveLength(1);
    // Abbrechen is the one close control of the dialog while its form has the bar.
    expect(within(dialog).queryByRole("button", { name: "Schließen" })).toBeNull();
    await userEvent.type(field, "Basilikum");
    await userEvent.click(cancel);
    expect(await screen.findByRole("dialog", QUESTION)).toBeTruthy();
  });

  it("US-QS-32 a dialog from 1024 px without a form has its close control at the leading edge of the top bar and no actions", async () => {
    setViewportWidth(1280);
    render(
      <MemoryRouter initialEntries={["/start"]}>
        <LayerHost>
          <LayerOpener id="text">Text</LayerOpener>
          <LayerSheet id="text" title="Text">
            <p>Nur Text</p>
          </LayerSheet>
        </LayerHost>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Text" }));
    const dialog = await screen.findByRole("dialog", { name: "Text" });
    expect(dialog.querySelector("[data-form-bar]")).toBeNull();
    const close = within(dialog).getByRole("button", { name: "Schließen" });
    expect(close.closest("[data-top-bar-leading]")).not.toBeNull();
    expect(dialog.querySelector("[data-top-bar-trailing]")?.textContent).toBe("");
    expect(dialog.querySelector("[data-layer-bar]")).toBeNull();
  });
});

/** A form with two steps that reports its input and, on its second step, the step its Back takes (SG-NAV-05). */
function StepForm() {
  const [step, setStep] = useState(1);
  useUnsavedInput(true, step === 2 ? () => setStep(1) : null);
  return (
    <div>
      <p>{`Schritt ${step}`}</p>
      <button type="button" onClick={() => setStep(2)}>
        Weiter
      </button>
    </div>
  );
}

function BrowserBack() {
  const navigate = useNavigate();
  return <button onClick={() => void navigate(-1)}>Browser zurück</button>;
}

describe("US-QS-32 · SG-NAV-05 a form with steps: the system Back takes one step before the layer asks", () => {
  it("US-QS-32 · SG-NAV-05 Back from the second step shows the first and asks nothing; Back from the first asks Eingabe verwerfen?", async () => {
    setViewportWidth(360);
    render(
      <MemoryRouter initialEntries={["/start"]}>
        <Probe />
        <LayerHost>
          <LayerOpener id="schritte">Schritte</LayerOpener>
          <LayerSheet id="schritte" title="Schritte">
            <StepForm />
          </LayerSheet>
        </LayerHost>
        <BrowserBack />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Schritte" }));
    await screen.findByRole("dialog", { name: "Schritte" });
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
    expect(screen.getByText("Schritt 2")).toBeTruthy();
    fireEvent.click(screen.getByText("Browser zurück"));
    expect(await screen.findByText("Schritt 1")).toBeTruthy();
    expect(screen.queryByRole("dialog", QUESTION)).toBeNull();
    expect(search).toContain("sheet=schritte");
    fireEvent.click(screen.getByText("Browser zurück"));
    expect(await screen.findByRole("dialog", QUESTION)).toBeTruthy();
    expect(search).toContain("sheet=schritte");
  });

  it("US-QS-32 · SG-NAV-05 the close of the layer is no step: Abbrechen on the second step still asks", async () => {
    setViewportWidth(360);
    render(
      <MemoryRouter initialEntries={["/start"]}>
        <LayerHost>
          <LayerOpener id="schritte">Schritte</LayerOpener>
          <LayerSheet id="schritte" title="Schritte">
            <StepForm />
          </LayerSheet>
        </LayerHost>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Schritte" }));
    const sheet = await screen.findByRole("dialog", { name: "Schritte" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Weiter" }));
    await userEvent.click(await within(sheet).findByRole("button", { name: "Schließen" }));
    expect(await screen.findByRole("dialog", QUESTION)).toBeTruthy();
    expect(screen.getByText("Schritt 2")).toBeTruthy();
  });
});
