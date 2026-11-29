// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsRow } from "./settings-row";

afterEach(cleanup);

const show = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <SettingsRow id="profile" title="Profil" value="Anna · Europe/Berlin" />
    </MemoryRouter>,
  );

describe("US-QS-12 · SG-SHAPE-02 the row of a settings group", () => {
  it("US-QS-12 · issue 2692 a row with a name and a value is a row, not a pill: it has the radius of a row, and its border in forced colors is whole", () => {
    show();
    const row = screen.getByRole("button", { name: /^Profil/ });
    // A pill is for one line of text (SG-SHAPE-02): the class merge replaces the radius of the button size.
    expect(row.className).toContain("rounded-xl");
    expect(row.className).not.toContain("rounded-pill");
    // The border of a button in forced colors (Button) stays: the rows are separated by the gap of their list.
    expect(row.className).toContain("forced-colors:border");
  });

  it("US-QS-12 · issue 2692 the focus ring lies inside the row, so a list that clips its rows never cuts it", () => {
    show();
    const row = screen.getByRole("button", { name: /^Profil/ });
    expect(row.className).toContain("focus-visible:ring-inset");
    expect(row.className).toContain("focus-visible:ring-offset-0");
    expect(row.className).not.toContain("focus-visible:ring-offset-2");
  });
});
