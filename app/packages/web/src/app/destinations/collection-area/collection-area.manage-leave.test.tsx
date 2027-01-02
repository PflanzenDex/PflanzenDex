// @vitest-environment jsdom
// US-PHA-03, SG-FORM-06, issue 3477: opening the management of locations from the page of a plant leaves that page, so
// with unsaved input there it asks "Eingabe verwerfen?" first, and "Weiter bearbeiten" takes no step. Both openers of the
// management go this way: the button "Standorte verwalten" and the item of the menu "Ansicht".
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { BrowserRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { PageGuard } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/page-guard";
import {
  discardInput,
  question,
} from "../../../shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { useManage } from "../../sammlung-view";
import { ViewMenu } from "./view-menu/view-menu";

const PAGE = "/collection/plant/a1";
let seen = "";

function Probe() {
  const { pathname, search } = useLocation();
  seen = `${pathname}${search}`;
  return null;
}

/** A page with a form of its own that holds typed input. */
function Draft() {
  const [text, setText] = useState("");
  useUnsavedInput(text !== "");
  return <input aria-label="Entwurf" value={text} onChange={(e) => setText(e.target.value)} />;
}

function Button() {
  const manage = useManage();
  return (
    <button type="button" onClick={() => manage.setOpen(true)}>
      Standorte verwalten
    </button>
  );
}

const openers = {
  button: () => userEvent.click(screen.getByRole("button", { name: "Standorte verwalten" })),
  menu: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Ansicht" }));
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Standorte und Lichtzonen verwalten" }),
    );
  },
};

beforeEach(() => window.history.replaceState(null, "", PAGE));
afterEach(cleanup);

describe("US-PHA-03 · SG-FORM-06 the management asks before it leaves a page with unsaved input (issue 3477)", () => {
  it.each(Object.entries(openers))(
    "US-PHA-03 the %s asks: 'Weiter bearbeiten' takes no step, 'Eingabe verwerfen' opens the management",
    async (_, open) => {
      render(
        <BrowserRouter>
          <FeaturesProvider features={{ pot_labels: false }}>
            <Probe />
            <PageGuard onBack={() => undefined} parentSearch="">
              {() => <Draft />}
            </PageGuard>
            <Button />
            <ViewMenu view="plants" />
          </FeaturesProvider>
        </BrowserRouter>,
      );
      const field = screen.getByRole<HTMLInputElement>("textbox", { name: "Entwurf" });
      await userEvent.type(field, "Fenster");

      await open();
      const asked = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
      await userEvent.click(within(asked).getByRole("button", { name: "Weiter bearbeiten" }));
      await waitFor(() => expect(question()).toBeNull());
      expect(seen).toBe(PAGE);
      expect(field.value).toBe("Fenster");

      await open();
      await discardInput();
      await waitFor(() =>
        expect(seen).toBe("/collection?view=plants&manage=locations&list=locations"),
      );
    },
  );
});
