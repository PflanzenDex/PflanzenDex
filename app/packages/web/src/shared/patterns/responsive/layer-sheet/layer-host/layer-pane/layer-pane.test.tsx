// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { useInLayer } from "@/shared/ui/layer-scope";
import { FormBar } from "@/shared/ui/form-bar";
import { LayerHost, LayerOpener, LayerSheet } from "../../layer-sheet";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});

afterEach(cleanup);

/** Says where it stands: a layer (sheet or dialog) provides the scope for everything it holds (SG-LIST-01). */
function Scope(props: { name: string }) {
  return <p>{`${props.name}: ${useInLayer() ? "in a layer" : "on a page"}`}</p>;
}

function layer() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <LayerHost>
        <LayerOpener id="details">Details</LayerOpener>
        <LayerSheet id="details" title="Details" primaryAction={<Scope name="Aktion" />}>
          <Scope name="Inhalt" />
        </LayerSheet>
      </LayerHost>
    </MemoryRouter>,
  );
}

async function open() {
  await userEvent.click(screen.getByRole("button", { name: "Details" }));
  return screen.findByRole("dialog", { name: "Details" });
}

describe("US-QS-15 · SG-LIST-01 every container of a layer gives its scope to all it holds", () => {
  it.each([
    ["a phone sheet", 360],
    ["a dialog", 800],
    ["a centred dialog from 1024 px", 1280],
  ] as const)(
    "US-QS-15 in %s the content and the primary action are in the layer scope",
    async (_name, width) => {
      setViewportWidth(width);
      layer();
      const container = await open();
      expect(within(container).getByText("Inhalt: in a layer")).toBeTruthy();
      expect(within(container).getByText("Aktion: in a layer")).toBeTruthy();
    },
  );
});

describe("US-QS-32 · DS-62 the trailing place of the bar holds one confirming action", () => {
  it.each([
    ["a phone sheet", 360],
    ["a centred dialog from 1024 px", 1280],
  ] as const)(
    "US-QS-32 in %s a form with its own bar takes the trailing place from the primary action of the layer",
    async (_name, width) => {
      setViewportWidth(width);
      render(
        <MemoryRouter initialEntries={["/"]}>
          <LayerHost>
            <LayerOpener id="details">Details</LayerOpener>
            <LayerSheet id="details" title="Details" primaryAction={<button>Fertig</button>}>
              <form id="inner" onSubmit={(event) => event.preventDefault()}>
                <input aria-label="Name" />
              </form>
              <FormBar formId="inner">Sichern</FormBar>
            </LayerSheet>
          </LayerHost>
        </MemoryRouter>,
      );
      const layer = await open();
      const trailing = layer.querySelector("[data-top-bar-trailing]") as HTMLElement;
      await within(trailing).findByRole("button", { name: "Sichern" });
      expect(within(trailing).queryByRole("button", { name: "Fertig" })).toBeNull();
    },
  );

  it("US-QS-32 without such a form the primary action stands at the trailing edge, next to the close control", async () => {
    setViewportWidth(360);
    layer();
    const sheet = await open();
    const trailing = sheet.querySelector("[data-top-bar-trailing]") as HTMLElement;
    expect(within(trailing).getByText("Aktion: in a layer")).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Schließen" })).toBeTruthy();
  });
});
