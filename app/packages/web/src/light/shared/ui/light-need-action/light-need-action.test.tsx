// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import { LightNeedAction } from "./light-need-action";

afterEach(cleanup);

/** The care profile in miniature: the next step and the zone choice it moves the focus to. */
function ZoneChoiceNextStep() {
  const zone = useRef<HTMLSelectElement | null>(null);
  return (
    <MemoryRouter>
      <LightNeedAction
        speciesId="sp7"
        speciesName="Monstera"
        onChoose={() => zone.current?.focus()}
      />
      <select ref={zone} aria-label="Lichtzone">
        <option value="">Katalog gilt</option>
      </select>
    </MemoryRouter>
  );
}

describe("US-LIC-01 the next step of an unknown light need (P-09)", () => {
  it("US-LIC-01: Given an unknown lux need, when the next step is shown, then it links to the care profile of the species at the zone choice", () => {
    render(
      <MemoryRouter>
        <LightNeedAction speciesId="sp7" speciesName="Monstera" tab="collection" />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Lichtbedarf eintragen für „Monstera“" });
    expect(link.textContent).toBe("Lichtbedarf eintragen");
    expect(link.getAttribute("href")).toBe("/collection/species/sp7?sheet=care&field=lichtbedarf");
  });

  it("US-LIC-01: Given the inline variant in a line of text, when it is shown, then it is a text link with the species name", () => {
    render(
      <MemoryRouter>
        <LightNeedAction speciesId="sp7" speciesName="Monstera" tab="collection" inline />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Lichtbedarf eintragen für „Monstera“" });
    expect(link.textContent).toBe("Lichtbedarf eintragen");
    expect(link.getAttribute("href")).toBe("/collection/species/sp7?sheet=care&field=lichtbedarf");
  });

  it("US-LIC-01: Given the zone choice on the same page, when the next step is used, then the focus moves to the zone choice", async () => {
    render(<ZoneChoiceNextStep />);
    await userEvent.click(
      screen.getByRole("button", { name: "Lichtbedarf eintragen für „Monstera“" }),
    );
    expect(document.activeElement).toBe(screen.getByLabelText("Lichtzone"));
  });
});

describe("US-QS-32 · SG-BTN-01 the next step of an unknown light need is tinted, not outlined (FX-39 sweep 3)", () => {
  it("US-QS-32 · SG-BTN-01 the link to the care profile is a tinted button without a border", () => {
    render(
      <MemoryRouter>
        <LightNeedAction speciesId="sp7" speciesName="Monstera" />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Lichtbedarf eintragen für „Monstera“" });
    expect(isTinted(link)).toBe(true);
    expect(hasOwnBorder(link)).toBe(false);
  });

  it("US-QS-32 · SG-BTN-01 the button that moves the focus to the zone choice is tinted too", () => {
    render(<ZoneChoiceNextStep />);
    const button = screen.getByRole("button", { name: "Lichtbedarf eintragen für „Monstera“" });
    expect(isTinted(button)).toBe(true);
    expect(hasOwnBorder(button)).toBe(false);
  });
});

describe("US-QS-32 · SG-NAV-08 the next step of an unknown light need opens the species page in the tab of its caller", () => {
  it("US-QS-32 a link from a place that belongs to no tab keeps Entdecken", () => {
    render(
      <MemoryRouter>
        <LightNeedAction speciesId="sp7" speciesName="Monstera" />
      </MemoryRouter>,
    );
    expect(
      screen
        .getByRole("link", { name: "Lichtbedarf eintragen für „Monstera“" })
        .getAttribute("href"),
    ).toBe("/discover/species/sp7?sheet=care&field=lichtbedarf");
  });

  it("US-QS-32 the link pushes the page of the Sammlung with the state of a pushed page, so the chevron goes back", async () => {
    function State() {
      const { pathname, state } = useLocation();
      return <p data-testid="at">{`${pathname} ${JSON.stringify(state)}`}</p>;
    }
    render(
      <MemoryRouter initialEntries={["/collection?view=species"]}>
        <Routes>
          <Route
            path="/collection"
            element={<LightNeedAction speciesId="sp7" speciesName="Monstera" tab="collection" />}
          />
          <Route path="/collection/species/:pageId" element={<State />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(
      screen.getByRole("link", { name: "Lichtbedarf eintragen für „Monstera“" }),
    );
    expect(screen.getByTestId("at").textContent).toBe(
      '/collection/species/sp7 {"pagePushed":true}',
    );
  });
});

/** The page below and the open entry, and a "Back" that shows which entry is left. */
function History(props: { replace: boolean }) {
  const { pathname, search } = useLocation();
  return (
    <>
      <span data-testid="at">{`${pathname}${search}`}</span>
      <LightNeedAction
        speciesId="sp7"
        speciesName="Monstera"
        tab="collection"
        replace={props.replace}
      />
    </>
  );
}

function Back() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      zurück
    </button>
  );
}

describe("US-LIC-05 · Q-32 the next step from a layer replaces the entry of the layer", () => {
  const open = (replace: boolean) =>
    render(
      <MemoryRouter
        initialEntries={["/collection?view=plants", "/collection?sheet=zones"]}
        initialIndex={1}
      >
        <History replace={replace} />
        <Back />
      </MemoryRouter>,
    );

  it("with `replace` Back lands on the view below the layer, not on the open layer", async () => {
    open(true);
    await userEvent.click(screen.getByRole("link", { name: /Lichtbedarf eintragen/ }));
    expect(screen.getByTestId("at").textContent).toBe(
      "/collection/species/sp7?sheet=care&field=lichtbedarf",
    );
    await userEvent.click(screen.getByRole("button", { name: "zurück" }));
    expect(screen.getByTestId("at").textContent).toBe("/collection?view=plants");
  });

  it("without `replace` the link pushes a page: Back lands on the layer", async () => {
    open(false);
    await userEvent.click(screen.getByRole("link", { name: /Lichtbedarf eintragen/ }));
    await userEvent.click(screen.getByRole("button", { name: "zurück" }));
    expect(screen.getByTestId("at").textContent).toBe("/collection?sheet=zones");
  });
});
