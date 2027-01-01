// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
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
    <GroupedList>
      <GroupedRow title="Gattung" value="28 Arten" />
    </GroupedList>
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

// US-QS-14 · DS-52 · DS-56 (issue 1697): while the card loads, the page shows one skeleton in the shape of the card.
function loading(picture: boolean) {
  return render(
    <MemoryRouter initialEntries={["/collection/card/aloe"]}>
      <CardPage
        tab="collection"
        embedded={false}
        picture={picture}
        title="Sammlerkarte"
        status="pending"
        errorText={undefined}
        onRetry={() => undefined}
        loadingText="Sammlerkarte wird geladen …"
        gone={gone}
      >
        {null}
      </CardPage>
    </MemoryRouter>,
  );
}

describe("US-QS-14 issue 1697 the pending card page", () => {
  it.each([
    ["with a picture", true],
    ["without a picture", false],
  ] as const)(
    "US-QS-14 · DS-56 · DS-57 %s: the skeleton is there at once, with one status that says what loads and no shapeless loader",
    (_name, picture) => {
      const { container } = loading(picture);
      expect(screen.getAllByRole("status")).toHaveLength(1);
      expect(screen.getByRole("status").textContent).toContain("Sammlerkarte wird geladen …");
      // The sprout of the shapeless loader is a drawing inside the status; a skeleton has none.
      expect(screen.getByRole("status").querySelector("svg")).toBeNull();
      expect(container.querySelectorAll("[data-skeleton-line]").length).toBeGreaterThan(2);
      expect(screen.getByRole("heading", { level: 1, name: "Sammlerkarte" })).toBeTruthy();
    },
  );

  it("US-QS-14 · DS-52 the card with a picture reserves the 4:3 box of the photo in the card surface", () => {
    const { container } = loading(true);
    const photo = container.querySelector('[data-skeleton="photo"]');
    expect(photo?.className).toContain("aspect-[4/3]");
    expect(photo?.closest('[data-skeleton="card"]')?.className).toContain("rounded-card");
  });

  it("US-QS-14 · DS-52 the card without a picture has no photo box", () => {
    const { container } = loading(false);
    expect(container.querySelector('[data-skeleton="photo"]')).toBeNull();
  });
});

// US-QS-32 · SG-HEAD-02 (issue 2962): every page in the side pane has the same title bar, the card pages too.
function pane(props: { status: "ready" | "pending" | "error"; found?: boolean }) {
  setViewportWidth(1024);
  return render(
    <MemoryRouter initialEntries={["/collection/card/aloe"]}>
      <CardPage
        tab="collection"
        embedded
        title="Echte Aloe"
        status={props.status}
        errorText={props.status === "error" ? "Das ging schief." : undefined}
        onRetry={() => undefined}
        loadingText="Wird geladen …"
        gone={gone}
      >
        {props.found === false ? null : sections}
      </CardPage>
    </MemoryRouter>,
  );
}

const bar = () => document.querySelector("[data-pane-bar]") as HTMLElement;
const body = () => document.querySelector<HTMLElement>("[data-pane-body]");

describe("US-QS-32 · SG-HEAD-02 issue 2962 a card page in the pane has the title bar of every page in the pane", () => {
  it.each([
    ["loaded", { status: "ready" }],
    ["while it loads", { status: "pending" }],
    ["after a failed load", { status: "error" }],
    ["when there is no card", { status: "ready", found: false }],
  ] as const)(
    "US-QS-32 · SG-HEAD-04 %s: the bar holds the one title of the card and the one way back, and the region below does not repeat the name",
    (_name, props) => {
      pane(props);
      const title = screen.getByRole("heading", { level: 2, name: "Echte Aloe" });
      expect(bar().contains(title)).toBe(true);
      const controls = bar().querySelectorAll("a, button");
      expect(controls).toHaveLength(1);
      expect(controls[0]?.getAttribute("aria-label")).toBe("Zurück zu Sammlerkarten");
      expect(bar().nextElementSibling).toBe(body());
      expect(body()?.textContent).not.toContain("Echte Aloe");
      expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    },
  );

  it("US-QS-32 · DS-59 · DS-61 the card around the page clips, only the region under the bar scrolls", () => {
    pane({ status: "ready" });
    const card = bar().closest(".rounded-2xl") as HTMLElement;
    expect(card.className).toContain("overflow-hidden");
    expect(body()?.className).toContain("overflow-y-auto");
    expect(body()?.hasAttribute("data-scroll-region")).toBe(true);
    expect(body()?.textContent).toContain("Keine Behandlung bekannt");
  });

  it("US-QS-32 · SG-SHAPE-06 issue 3239 a group of the card shows flat rows on the text edge in the pane, not a surface on the card", () => {
    pane({ status: "ready" });
    expect(body()?.querySelector("ul")?.closest("[data-flat-groups]")).toBe(body());
  });

  it("US-QS-32 · SG-SHAPE-03 issue 3239 on a page of its own the group keeps its surface", () => {
    show({ found: true });
    expect(document.querySelector("ul")?.closest("[data-flat-groups]")).toBeNull();
  });

  it("US-QS-32 a page of its own has no pane bar", () => {
    show({ found: true });
    expect(bar()).toBeNull();
    expect(body()).toBeNull();
  });
});
