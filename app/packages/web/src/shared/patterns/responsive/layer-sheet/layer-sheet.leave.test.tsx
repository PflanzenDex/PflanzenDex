// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { FormBar } from "@/shared/ui/form-bar";
import {
  LayerHost,
  LayerOpener,
  LayerSheet,
  useLayer,
  useLayerLeave,
  useUnsavedInput,
} from "./layer-sheet";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});

afterEach(cleanup);

const QUESTION = { name: "Eingabe verwerfen?" };

/**
 * How the form of the layer takes "Abbrechen": `bar` with the close of the container, `own` with its own `onCancel` (as
 * the forms of the zones and locations do), `asks` with an `onCancel` that asks itself first (as the notes form does) and
 * `none` with no bar, so the layer has its close control.
 */
type Way = "bar" | "own" | "asks" | "none";

function Field(props: { way: Way; onCancel: () => void }) {
  const [text, setText] = useState("");
  useUnsavedInput(text !== "");
  const leave = useLayerLeave();
  const cancel =
    props.way === "own"
      ? props.onCancel
      : props.way === "asks"
        ? () => leave(props.onCancel)
        : undefined;
  return (
    <form id="leave-form" aria-label="Notiz erfassen" onSubmit={(event) => event.preventDefault()}>
      <label>
        Text
        <input value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      {props.way !== "none" && (
        <FormBar formId="leave-form" {...(cancel ? { onCancel: cancel } : {})}>
          Sichern
        </FormBar>
      )}
    </form>
  );
}

function Notes(props: { way: Way }) {
  const { closeLayer } = useLayer("notiz");
  return (
    <LayerSheet id="notiz" title="Notiz">
      <Field way={props.way} onCancel={closeLayer} />
    </LayerSheet>
  );
}

async function open(width: number, way: Way) {
  setViewportWidth(width);
  render(
    <MemoryRouter initialEntries={["/start"]}>
      <LayerHost>
        <LayerOpener id="notiz">Notiz</LayerOpener>
        <Notes way={way} />
      </LayerHost>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Notiz" }));
  const dialog = await screen.findByRole("dialog", { name: "Notiz" });
  return { dialog, field: within(dialog).getByLabelText("Text") as HTMLInputElement };
}

const press = (dialog: HTMLElement, name: string) =>
  userEvent.click(within(dialog).getByRole("button", { name }));

const backdrop = () =>
  document.querySelector<HTMLElement>("[data-vaul-overlay], .fixed.inset-0.z-50") as HTMLElement;

/** Every way out of a layer that holds a form; each is the same leave (SG-SHEET-04). */
const WAYS = [
  { name: "Abbrechen", way: "bar", out: (d: HTMLElement) => press(d, "Abbrechen") },
  {
    name: "Abbrechen with the form's own onCancel",
    way: "own",
    out: (d: HTMLElement) => press(d, "Abbrechen"),
  },
  {
    name: "Abbrechen with an onCancel that asks itself",
    way: "asks",
    out: (d: HTMLElement) => press(d, "Abbrechen"),
  },
  { name: "Escape", way: "bar", out: () => userEvent.keyboard("{Escape}") },
  { name: "the close control", way: "none", out: (d: HTMLElement) => press(d, "Schließen") },
  { name: "the backdrop", way: "own", out: () => userEvent.click(backdrop()) },
] as const;

describe.each([360, 1280])(
  "US-QS-32 · SG-FORM-06 · SG-SHEET-04 every way out of a layer asks alike at %i px",
  (width) => {
    it.each(WAYS)(
      "US-QS-32 · SG-FORM-06 $name: typed input asks once and Eingabe verwerfen closes",
      async ({ way, out }) => {
        const { dialog, field } = await open(width, way);
        await userEvent.type(field, "Basilikum");
        await out(dialog);
        const question = await screen.findByRole("dialog", QUESTION);
        await press(question, "Weiter bearbeiten");
        await waitFor(() => expect(screen.queryByRole("dialog", QUESTION)).toBeNull());
        expect(field.value).toBe("Basilikum");
        await out(dialog);
        await press(await screen.findByRole("dialog", QUESTION), "Eingabe verwerfen");
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notiz" })).toBeNull());
        expect(screen.queryByRole("dialog", QUESTION)).toBeNull();
      },
    );

    it.each(WAYS)(
      "US-QS-32 · SG-FORM-06 $name: unchanged input closes at once without a question",
      async ({ way, out }) => {
        const { dialog } = await open(width, way);
        await out(dialog);
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Notiz" })).toBeNull());
        expect(screen.queryByRole("dialog", QUESTION)).toBeNull();
      },
    );
  },
);

/** A layer of two views: "Abbrechen" of the second goes back to the first, inside the same layer. */
function TwoViews(props: { onBack: () => void }) {
  const [second, setSecond] = useState(true);
  return (
    <LayerSheet id="notiz" title="Notiz">
      {second ? (
        <Field
          way="own"
          onCancel={() => {
            props.onBack();
            setSecond(false);
          }}
        />
      ) : (
        <p>Erste Ansicht</p>
      )}
    </LayerSheet>
  );
}

async function openSecondView(onBack: () => void) {
  setViewportWidth(360);
  render(
    <MemoryRouter initialEntries={["/start"]}>
      <LayerHost>
        <LayerOpener id="notiz">Notiz</LayerOpener>
        <TwoViews onBack={onBack} />
      </LayerHost>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Notiz" }));
  return screen.findByRole("dialog", { name: "Notiz" });
}

describe("US-QS-32 · SG-FORM-06 an Abbrechen that goes back inside the layer", () => {
  it("US-QS-32 · SG-FORM-06 goes back at once when nothing is typed, and the layer stays", async () => {
    const back = vi.fn();
    const dialog = await openSecondView(back);
    await press(dialog, "Abbrechen");
    expect(await within(dialog).findByText("Erste Ansicht")).toBeTruthy();
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", QUESTION)).toBeNull();
  });

  it("US-QS-32 · SG-FORM-06 asks while input is typed, goes back only after Eingabe verwerfen and keeps the layer", async () => {
    const back = vi.fn();
    const dialog = await openSecondView(back);
    await userEvent.type(within(dialog).getByLabelText("Text"), "Basilikum");
    await press(dialog, "Abbrechen");
    const question = await screen.findByRole("dialog", QUESTION);
    expect(back).not.toHaveBeenCalled();
    await press(question, "Eingabe verwerfen");
    expect(await within(dialog).findByText("Erste Ansicht")).toBeTruthy();
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { name: "Notiz" })).toBeTruthy();
  });
});
