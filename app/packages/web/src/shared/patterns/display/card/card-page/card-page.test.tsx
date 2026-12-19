// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CardSection } from "../card-more/card-more";
import { CardPage } from "./card-page";

// US-TAU-01 · US-QS-32 (#2931): the page of the details of a card is the same for a card of a tab (named by `tab`) and for a
// card that stands in no tab, as the match card of "Freunde" (named by `back`).

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

const gone = { title: "Nicht da" };
const sections = (
  <CardSection title="Gesundheit">
    <p>Keine Behandlung bekannt</p>
  </CardSection>
);

beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function show(props: { found: boolean; onBack?: () => void }) {
  return render(
    <MemoryRouter initialEntries={["/friends/match", "/friends/match/card/o1"]} initialIndex={1}>
      <Routes>
        <Route
          path="/friends/match/card/:offerId"
          element={
            <CardPage
              back={{
                label: "Zurück zu Passende Angebote",
                onBack: props.onBack ?? (() => undefined),
                parent: "/friends/match",
              }}
              embedded={false}
              title="Echte Aloe"
              status="ready"
              errorText={undefined}
              onRetry={() => undefined}
              loadingText="Wird geladen …"
              gone={gone}
            >
              {props.found ? sections : null}
            </CardPage>
          }
        />
        <Route path="*" element={<p>Das Deck</p>} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

describe("US-TAU-01 · US-QS-32 the page of a card that stands in no tab names its own way back", () => {
  it("US-TAU-01 · US-QS-32 the header has the card name as its one h1 and the chevron named by the caller, the sections one level below", () => {
    const onBack = vi.fn();
    show({ found: true, onBack });
    expect(screen.getByRole("heading", { level: 1, name: "Echte Aloe" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Gesundheit" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    return userEvent
      .click(screen.getByRole("button", { name: "Zurück zu Passende Angebote" }))
      .then(() => expect(onBack).toHaveBeenCalledTimes(1));
  });

  it("US-TAU-01 · SG-NAV-09 · P-10 a card that is not there says so, without a description when the caller gives none, and leads to the parent with a replace", async () => {
    show({ found: false });
    expect(screen.getByText("Nicht da")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Echte Aloe" })).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Passende Angebote" }));
    expect(screen.getByText("Das Deck")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/friends/match");
  });
});
