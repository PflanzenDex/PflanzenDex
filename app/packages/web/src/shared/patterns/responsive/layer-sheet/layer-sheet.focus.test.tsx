// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { setCoarsePointer, setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost, LayerSheet } from "./layer-sheet";

afterEach(() => {
  cleanup();
  setCoarsePointer(false);
});

// US-QS-32, SG-SHEET-07: on a touch device a sheet or dialog that edits stored values opens with the focus on its title, with
// no ring and no keyboard; only a form for typing something new focuses its first field; the ring is for keyboard input only.

function Layer(props: { editsStored?: boolean }) {
  return (
    <MemoryRouter initialEntries={["/?sheet=profil"]}>
      <LayerHost>
        <LayerSheet
          id="profil"
          title="Profil"
          {...(props.editsStored ? { editsStored: true } : {})}
        >
          <label>
            Anzeigename
            <input defaultValue="Moni" />
          </label>
          <button type="button">Sichern</button>
        </LayerSheet>
      </LayerHost>
    </MemoryRouter>
  );
}

const WIDTHS = [
  ["a phone sheet", 360, "dialog"],
  ["a dialog", 800, "dialog"],
  ["a centred dialog from 1024 px", 1440, "dialog"],
] as const;

describe("US-QS-32 · SG-SHEET-07 a sheet or dialog that edits stored values opens on its title on a touch device", () => {
  it.each(WIDTHS)(
    "US-QS-32 · SG-SHEET-07 %s on a touch device opens on its title, not on the field with the stored text, and the text is not selected",
    async (_name, width, role) => {
      setCoarsePointer(true);
      setViewportWidth(width);
      render(<Layer editsStored />);
      const layer = await screen.findByRole(role, { name: "Profil" });
      const title = within(layer).getByRole("heading", { name: "Profil" });
      await waitFor(() => expect(document.activeElement).toBe(title));
      const field = within(layer).getByLabelText("Anzeigename") as HTMLInputElement;
      expect(field.selectionStart === field.selectionEnd).toBe(true);
    },
  );

  it.each(WIDTHS)(
    "US-QS-32 · SG-SHEET-07 %s with a fine pointer opens on its first field, also when it edits stored values",
    async (_name, width, role) => {
      setViewportWidth(width);
      render(<Layer editsStored />);
      const layer = await screen.findByRole(role, { name: "Profil" });
      const field = within(layer).getByLabelText("Anzeigename");
      await waitFor(() => expect(document.activeElement).toBe(field));
    },
  );

  it.each(WIDTHS)(
    "US-QS-32 · SG-SHEET-07 %s for typing something new opens on its first field on a touch device too",
    async (_name, width, role) => {
      setCoarsePointer(true);
      setViewportWidth(width);
      render(<Layer />);
      const layer = await screen.findByRole(role, { name: "Profil" });
      const field = within(layer).getByLabelText("Anzeigename");
      await waitFor(() => expect(document.activeElement).toBe(field));
    },
  );

  it.each(WIDTHS)(
    "US-QS-32 · SG-SHEET-07 the title of %s draws no browser outline and its ring is for keyboard input only",
    async (_name, width, role) => {
      setViewportWidth(width);
      render(<Layer editsStored />);
      const layer = await screen.findByRole(role, { name: "Profil" });
      const classes = within(layer).getByRole("heading", { name: "Profil" }).className.split(/\s+/);
      expect(classes).toContain("focus-visible:outline-none");
      expect(classes).toContain("keyboard-input:focus-visible:ring-2");
      expect(classes).not.toContain("focus:ring-2");
      expect(classes.some((c) => /^focus:/.test(c))).toBe(false);
    },
  );
});

describe("US-QS-32 · SG-SHEET-07 · issue 1939 a field inside a closed disclosure is not the first field of a layer", () => {
  function Folded() {
    return (
      <MemoryRouter initialEntries={["/?sheet=lampen"]}>
        <LayerHost>
          <LayerSheet id="lampen" title="Lampen">
            <details>
              <summary>Growbox</summary>
              <label>
                Zustand
                <select defaultValue="active">
                  <option value="active">Aktiv</option>
                </select>
              </label>
            </details>
          </LayerSheet>
        </LayerHost>
      </MemoryRouter>
    );
  }

  it.each(WIDTHS)(
    "US-QS-32 · SG-SHEET-07 · issue 1939 %s opens on its title when its only field is folded away, so no row takes the ring",
    async (_name, width, role) => {
      setViewportWidth(width);
      render(<Folded />);
      const layer = await screen.findByRole(role, { name: "Lampen" });
      const title = within(layer).getByRole("heading", { name: "Lampen" });
      await waitFor(() => expect(document.activeElement).toBe(title));
    },
  );

  it("US-QS-32 · SG-SHEET-07 · issue 1939 a field inside an opened disclosure still counts as the first field", async () => {
    setViewportWidth(360);
    render(
      <MemoryRouter initialEntries={["/?sheet=lampen"]}>
        <LayerHost>
          <LayerSheet id="lampen" title="Lampen">
            <details open>
              <summary>Growbox</summary>
              <label>
                Name
                <input defaultValue="Growbox" />
              </label>
            </details>
          </LayerSheet>
        </LayerHost>
      </MemoryRouter>,
    );
    const field = await screen.findByLabelText("Name");
    await waitFor(() => expect(document.activeElement).toBe(field));
  });
});
