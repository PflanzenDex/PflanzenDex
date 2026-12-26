// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { LayerHost, LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { SettingsRow } from "./settings-row";

afterEach(cleanup);

/** The text of an element with the no-break space before a dot read as a space (the meta line, issue 2606). */
const flat = (el: HTMLElement) => (el.textContent ?? "").replace(/\u00a0/g, " ").trim();

function Where() {
  const { search } = useLocation();
  return <span data-testid="where">{search}</span>;
}

const show = (value?: string) =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <LayerHost>
        <GroupedList>
          <SettingsRow id="profile" title="Profil" {...(value === undefined ? {} : { value })} />
        </GroupedList>
        <LayerSheet id="profile" title="Profil">
          <p>Inhalt</p>
        </LayerSheet>
      </LayerHost>
      <Where />
    </MemoryRouter>,
  );

describe("US-QS-32 · SG-SHAPE-03 the row of a settings group", () => {
  it("US-QS-32 a row is a row of a grouped list: one button with its name, its value under it and the chevron of a row that opens a layer", () => {
    show("Anna · Europe/Berlin");
    const row = screen.getByRole("button", { name: /^Profil/ });
    expect(row.closest("li")).not.toBeNull();
    expect(row.closest("ul")).not.toBeNull();
    expect(row.getAttribute("aria-haspopup")).toBe("dialog");
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(flat(row)).toBe("Profil Anna · Europe/Berlin");
    expect(row.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    // A grouped row is no pill (SG-SHAPE-02) and the ring lies inside the row, so a group that clips its rows never cuts it.
    expect(row.className).not.toContain("rounded-pill");
    expect(row.className).toContain("focus-visible:ring-inset");
  });

  it("US-QS-32 · issue 2800 a row without a value shows no value, no dash and no retry line", () => {
    show();
    const row = screen.getByRole("button", { name: "Profil" });
    expect(flat(row)).toBe("Profil");
    expect(screen.queryByText(/–|Nicht geladen|Erneut versuchen/)).toBeNull();
  });

  it("US-QS-15 a press opens the layer of the row and the row says it is open", async () => {
    const user = userEvent.setup();
    show("Anna");
    await user.click(screen.getByRole("button", { name: /^Profil/ }));
    expect(screen.getByTestId("where").textContent).toBe("?sheet=profile");
    expect(await screen.findByRole("dialog", { name: "Profil" })).toBeTruthy();
    const opener = screen.getByRole("button", { name: /^Profil/, hidden: true });
    expect(opener.getAttribute("aria-expanded")).toBe("true");
  });
});
