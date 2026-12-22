// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { GroupedList, GroupedRow } from "./grouped-list";

afterEach(cleanup);

const show = (body?: string) => {
  render(
    <MemoryRouter>
      <GroupedList>
        <GroupedRow
          to="/unlock/swapping"
          title="Tauschbörse"
          meta="Braucht noch 3 Pflanzen."
          {...(body === undefined ? {} : { body })}
        />
      </GroupedList>
    </MemoryRouter>,
  );
  return screen.getByRole("link");
};

describe("US-QS-32 · SG-LIST-04 a row may say what it is for, between its name and its meta line", () => {
  it("US-QS-32 name, body and meta read in this order, the name semibold and the body in body text", () => {
    const link = show("Tausche Pflanzen mit deinen Freunden.");
    expect(link.textContent).toBe(
      "Tauschbörse Tausche Pflanzen mit deinen Freunden. Braucht noch 3 Pflanzen.",
    );
    expect(within(link).getByText("Tauschbörse").className).toContain("font-semibold");
    const body = within(link).getByText(/^Tausche/);
    expect(body.className).toContain("text-base");
    expect(body.className).not.toMatch(/truncate|line-clamp|whitespace-nowrap|text-muted/);
  });

  it("US-QS-32 without a body the name keeps the normal weight", () => {
    const link = show();
    expect(within(link).getByText("Tauschbörse").className).toContain("font-normal");
  });
});
