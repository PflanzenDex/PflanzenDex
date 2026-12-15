// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { isActivePath } from "../navigation/reselect-link/reselect-link";
import {
  pushedPageAddress,
  pushedPageKindOf,
  pushedPagePattern,
  useCardPageId,
  useParentBack,
} from "./pushed-page";

afterEach(cleanup);

function Probe(props: { tab: "collection" | "discover" }) {
  const id = useCardPageId();
  const back = useParentBack(props.tab, "card");
  return (
    <output>
      {String(id)}|{back.parent}|{back.label}
    </output>
  );
}

const at = (path: string, tab: "collection" | "discover") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Probe tab={tab} />
    </MemoryRouter>,
  );
const text = () => screen.getByRole("status", { hidden: true }).textContent;

describe("US-QS-32 the details of a card are a pushed page in the stack of the tab the card stands in", () => {
  it("US-QS-32 each tab has its own base and a pattern with the id parameter", () => {
    expect(pushedPagePattern("collection", "card")).toBe("/collection/card/:pageId");
    expect(pushedPagePattern("discover", "card")).toBe("/discover/card/:pageId");
    expect(pushedPageAddress("collection", "card", "Ficus benjamina")).toBe(
      "/collection/card/Ficus%20benjamina",
    );
    expect(pushedPageAddress("discover", "card", "Aloe vera")).toBe("/discover/card/Aloe%20vera");
    expect(pushedPageKindOf("/collection/card/Ficus%20benjamina")).toBe("card");
    expect(pushedPageKindOf("/discover/card/Aloe%20vera")).toBe("card");
  });

  it("US-QS-32 the address decides which species the page shows; any other address names none", () => {
    at("/collection/card/Ficus%20benjamina", "collection");
    expect(text()).toContain("Ficus benjamina|");
    cleanup();
    at("/discover?view=suggestions", "discover");
    expect(text()).toContain("null|");
  });

  it("US-QS-32 · SG-NAV-09 a name that does not decode names an empty species, so the page says the card is not there", () => {
    at("/discover/card/%E0%A4%A", "discover");
    expect(text()).toMatch(/^\|/);
  });

  it("US-QS-32 · SG-NAV-05 the chevron of a collector card leads to the species of the Sammlung, named after it", () => {
    at("/collection/card/Ficus%20benjamina", "collection");
    expect(text()).toContain("/collection?view=species|Zurück zur Sammlung");
  });

  it("US-QS-32 · SG-NAV-05 the chevron of a suggestion card leads to the suggestions of Entdecken, named after it", () => {
    at("/discover/card/Aloe%20vera", "discover");
    expect(text()).toContain("/discover?view=suggestions|Zurück zu Entdecken");
  });

  it("US-QS-32 a card page keeps the tab it stands in active", () => {
    expect(isActivePath("/collection/card/Ficus%20benjamina", "/collection")).toBe(true);
    expect(isActivePath("/discover/card/Aloe%20vera", "/discover")).toBe(true);
    expect(isActivePath("/discover/card/Aloe%20vera", "/collection")).toBe(false);
  });
});
