// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import {
  pushedPageAddress,
  pushedPageKindOf,
  pushedPagePattern,
  useParentBack,
  useWishPageId,
} from "./pushed-page";

afterEach(cleanup);

function Probe() {
  const id = useWishPageId();
  const back = useParentBack("collection", "wish");
  return (
    <output>
      {String(id)}|{back.parent}|{back.label}
    </output>
  );
}

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Probe />
    </MemoryRouter>,
  );

describe("US-QS-32 · F-0163 the page of a wish is a pushed page of the Sammlung", () => {
  it("US-QS-32 it has one address for both tabs and a pattern with the id parameter", () => {
    expect(pushedPagePattern("collection", "wish")).toBe("/collection/wish/:pageId");
    expect(pushedPageAddress("collection", "wish", "w 1")).toBe("/collection/wish/w%201");
    expect(pushedPageKindOf("/collection/wish/w1")).toBe("wish");
  });

  it("US-QS-32 the address decides which wish the page shows; any other address names none", () => {
    at("/collection/wish/w1");
    expect(screen.getByRole("status", { hidden: true }).textContent).toContain("w1|");
    cleanup();
    at("/collection?view=wishlist");
    expect(screen.getByRole("status", { hidden: true }).textContent).toContain("null|");
  });

  it("US-QS-32 · SG-NAV-09 an id that does not decode names an empty wish, so the page says it is not there", () => {
    at("/collection/wish/%E0%A4%A");
    expect(screen.getByRole("status", { hidden: true }).textContent).toMatch(/^\|/);
  });

  it("US-QS-32 · SG-NAV-05 the chevron leads to the wishes of the Sammlung", () => {
    at("/collection/wish/w1");
    expect(screen.getByRole("status", { hidden: true }).textContent).toContain(
      "/collection?view=wishlist|Zurück zur Sammlung",
    );
  });
});
