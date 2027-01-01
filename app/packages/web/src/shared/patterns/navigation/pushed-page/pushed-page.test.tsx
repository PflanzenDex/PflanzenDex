// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
  type InitialEntry,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  CATALOG_ADDRESS,
  COLLECTION_PROFILE_BASE,
  PATHS,
  PROFILE_BASE,
  SPECIES_MODE_ADDRESS,
  profileAddress,
  viewTitle,
} from "../navigation/navigation";
import { pageTitle } from "../nav-item";
import {
  PAGE_ID,
  PAGE_TABS,
  inAppBelow,
  pushedPageAddress,
  pushedPageKindOf,
  pushedPageLink,
  pushedPagePattern,
  pushedState,
  useOpenPage,
  useParentBack,
  useTodayBack,
  type PageTab,
} from "./pushed-page";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "");
});
beforeEach(() => window.history.replaceState(null, ""));

describe("US-QS-32 the address of a pushed page lies in the stack of its tab (SG-NAV-04, SG-NAV-08)", () => {
  it("US-QS-32 a species opened from Sammlung lives at /collection/species/<id>, from Entdecken at /discover/species/<id>", () => {
    expect(pushedPageAddress("collection", "species", "a1")).toBe("/collection/species/a1");
    expect(pushedPageAddress("discover", "species", "a1")).toBe("/discover/species/a1");
  });

  it("US-QS-32 the id is URI-encoded, and the address of a link without a tab stays the one of Entdecken", () => {
    expect(pushedPageAddress("collection", "species", "a 1/x")).toBe(
      "/collection/species/a%201%2Fx",
    );
    expect(profileAddress("a 1")).toBe(pushedPageAddress("discover", "species", "a 1"));
    expect(PROFILE_BASE).toBe("/discover/species");
    expect(COLLECTION_PROFILE_BASE).toBe("/collection/species");
  });

  it("US-QS-32 the route pattern of each tab carries the id as the parameter PAGE_ID", () => {
    expect(PAGE_ID).toBe("pageId");
    expect(pushedPagePattern("collection", "species")).toBe("/collection/species/:pageId");
    expect(pushedPagePattern("discover", "species")).toBe("/discover/species/:pageId");
  });

  it("US-QS-32 an address of a pushed page lies below the path of its tab, so the bar keeps that tab selected", () => {
    for (const tab of PAGE_TABS)
      expect(pushedPageAddress(tab, "species", "x").startsWith(`${PATHS[tab]}/`)).toBe(true);
  });

  it("US-QS-32 the kind of a page is read from the address in either tab, and from no other address", () => {
    expect(pushedPageKindOf("/collection/species/a1")).toBe("species");
    expect(pushedPageKindOf("/discover/species/a1")).toBe("species");
    for (const other of [
      "/collection",
      "/discover",
      "/collection/new",
      "/today/species/a1",
      "/species/a1",
    ])
      expect(pushedPageKindOf(other)).toBeNull();
  });

  it("US-QS-32 the page title of the species page is the same in both tabs", () => {
    for (const tab of PAGE_TABS)
      expect(viewTitle(pushedPageAddress(tab, "species", "a1"))).toBe(pageTitle("Artprofil"));
  });

  it("US-QS-32 the link of a page carries the state the app pushed it with, and an optional layer part", () => {
    expect(pushedPageLink("collection", "species", "a1")).toEqual({
      to: "/collection/species/a1",
      state: { pagePushed: true },
    });
    expect(pushedPageLink("collection", "species", "a1", "?page=care-profile").to).toBe(
      "/collection/species/a1?page=care-profile",
    );
    expect(pushedState({ proposalSaved: true })).toEqual({ pagePushed: true, proposalSaved: true });
  });
});

/** Shows where the router is and how it got there, so a test reads the target of the chevron. */
function Where() {
  const { pathname, search } = useLocation();
  return (
    <p data-testid="where">
      {pathname}
      {search} {useNavigationType()}
    </p>
  );
}

function Chevron(props: { tab: PageTab }) {
  const back = useParentBack(props.tab, "species");
  return (
    <button type="button" onClick={back.onBack}>
      {back.label}
    </button>
  );
}

function TodayChevron() {
  const back = useTodayBack();
  return (
    <button type="button" onClick={back.onBack}>
      {back.label}
    </button>
  );
}

function Opener(props: { tab: PageTab }) {
  const open = useOpenPage();
  return (
    <button type="button" onClick={() => open(props.tab, "species", "a1", { replace: true })}>
      öffnen
    </button>
  );
}

const app = (initialEntries: InitialEntry[], index?: number) => (
  <MemoryRouter
    {...(index === undefined ? {} : { initialIndex: index })}
    initialEntries={initialEntries}
  >
    <Routes>
      <Route path="/collection/species/:pageId" element={<Chevron tab="collection" />} />
      <Route path="/discover/species/:pageId" element={<Chevron tab="discover" />} />
      <Route path="/today/watering" element={<TodayChevron />} />
      {/* The overview of Heute, the entry the chevron goes back to; the test does not render its content. */}
      <Route path="/today" element={null} />
      <Route path="/collection" element={<Opener tab="collection" />} />
      <Route path="/discover" element={<Opener tab="discover" />} />
    </Routes>
    <Where />
  </MemoryRouter>
);

const where = () => screen.getByTestId("where").textContent;

describe("US-QS-32 · SG-NAV-05 the chevron of a pushed page goes where system Back goes", () => {
  it("US-QS-32 the chevron names the tab the page belongs to", () => {
    render(app(["/collection/species/a1"]));
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
    cleanup();
    render(app(["/discover/species/a1"]));
    expect(screen.getByRole("button", { name: "Zurück zu Entdecken" })).toBeTruthy();
  });

  it("US-QS-32 a page the app pushed: the chevron goes one entry back, to the entry it was opened from", async () => {
    render(
      app(
        [
          "/collection?view=species&sort=difficulty",
          { pathname: "/collection/species/a1", state: pushedState() },
        ],
        1,
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(where()).toBe("/collection?view=species&sort=difficulty POP");
  });

  it("US-QS-32 a direct link has no entry below: the chevron replaces the page by the place of its tab", async () => {
    render(app(["/collection/species/a1"]));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(where()).toBe(`${SPECIES_MODE_ADDRESS} REPLACE`);
    cleanup();
    render(app(["/discover/species/a1"]));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Entdecken" }));
    expect(where()).toBe(`${CATALOG_ADDRESS} REPLACE`);
  });

  it("US-QS-32 a link without the state does not count as pushed, so the chevron never leaves the app", async () => {
    render(app(["/somewhere-else", "/collection/species/a1"], 1));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(where()).toBe(`${SPECIES_MODE_ADDRESS} REPLACE`);
  });

  it("US-QS-32 a reload keeps the position of the entry: with an entry of the app below it the chevron still goes back", async () => {
    window.history.replaceState({ idx: 3 }, "");
    render(app(["/collection?view=species", "/collection/species/a1"], 1));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(where()).toBe("/collection?view=species POP");
  });

  it("US-QS-32 the first entry of the history has nothing below it, even when its state says it was pushed", () => {
    window.history.replaceState({ idx: 0 }, "");
    expect(inAppBelow({ pagePushed: true })).toBe(false);
    window.history.replaceState({ idx: 2 }, "");
    expect(inAppBelow(null)).toBe(true);
    window.history.replaceState(null, "");
    expect(inAppBelow(null)).toBe(false);
    expect(inAppBelow({ pagePushed: true })).toBe(true);
  });

  it("US-QS-32 a page opens in the tab of its caller, and replaces the entry of a layer it leaves behind", async () => {
    render(app(["/discover"]));
    await userEvent.click(screen.getByRole("button", { name: "öffnen" }));
    expect(where()).toBe("/discover/species/a1 REPLACE");
    cleanup();
    render(app(["/collection"]));
    await userEvent.click(screen.getByRole("button", { name: "öffnen" }));
    expect(where()).toBe("/collection/species/a1 REPLACE");
  });
});

describe("US-QS-18 · DS-58 · SG-NAV-05 the chevron of a list of Heute goes where system Back goes", () => {
  it("US-QS-18 the chevron is named for Heute", () => {
    render(app(["/today/watering"]));
    expect(screen.getByRole("button", { name: "Zurück zu Heute" })).toBeTruthy();
  });

  it("US-QS-18 a page the app pushed: the chevron goes one entry back, to the overview it was opened from", async () => {
    render(app(["/today", { pathname: "/today/watering", state: pushedState() }], 1));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Heute" }));
    expect(where()).toBe("/today POP");
  });

  it("US-QS-18 · F-0103 a direct link has no entry below: the chevron replaces the page by Heute", async () => {
    render(app(["/today/watering"]));
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Heute" }));
    expect(where()).toBe("/today REPLACE");
  });
});

function Next(props: { tab: PageTab }) {
  const open = useOpenPage();
  const { state } = useLocation();
  return (
    <>
      <button type="button" onClick={() => open(props.tab, "species", "a2")}>
        weiter
      </button>
      <p data-testid="state">{JSON.stringify(state)}</p>
    </>
  );
}

const listApp = (at: string) => (
  <MemoryRouter initialEntries={["/today", at]} initialIndex={1}>
    <Routes>
      <Route path="/collection" element={<Next tab="collection" />} />
      <Route path="/collection/species/:pageId" element={<Next tab="collection" />} />
      <Route path="/discover/species/:pageId" element={<Next tab="discover" />} />
    </Routes>
    <Where />
  </MemoryRouter>
);

describe("US-QS-32 · DS-59 a page opens beside its list from 1024 px, and as a page of its own below (split view)", () => {
  it("US-QS-32 from 1024 px the list's own address parts stay in the address, so the list beside the page shows what it showed", async () => {
    setViewportWidth(1280);
    render(listApp("/collection?view=species&sort=difficulty"));
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(where()).toBe("/collection/species/a2?view=species&sort=difficulty PUSH");
  });

  it("US-QS-32 from 1024 px a layer of the list is left behind: the page replaces its entry and the address keeps no layer part", async () => {
    setViewportWidth(1280);
    render(listApp("/collection?view=species&sheet=filter&ltab=pflege"));
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(where()).toBe("/collection/species/a2?view=species REPLACE");
  });

  it("US-QS-32 from 1024 px a second species chosen in the list replaces the page in the pane: it is a change inside the view, so one Back leaves it (SG-NAV-05)", async () => {
    setViewportWidth(1280);
    render(listApp("/discover/species/a1?view=catalog&q=ficus"));
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(where()).toBe("/discover/species/a2?view=catalog&q=ficus REPLACE");
  });

  it("US-QS-32 from 1024 px the page opens without a move of the focus: the row that was chosen keeps it, as in a split view", async () => {
    setViewportWidth(1280);
    render(listApp("/collection?view=species"));
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(screen.getByTestId("state").textContent).toContain('"keepFocus":true');
    expect(screen.getByTestId("state").textContent).toContain('"pagePushed":true');
  });

  it("US-QS-14 from 1024 px the page opened beside its list carries the mark besideList, which alone makes its Back cut", async () => {
    setViewportWidth(1280);
    render(listApp("/collection?view=species"));
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(screen.getByTestId("state").textContent).toContain('"besideList":true');
  });

  it("US-QS-32 from 1024 px a page of the other tab is a step into that tab: it pushes with a clean address and the focus moves to it", async () => {
    setViewportWidth(1280);
    render(listApp("/discover/species/a1?view=catalog&q=ficus"));
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(where()).toBe("/discover/species/a2?view=catalog&q=ficus REPLACE");
    cleanup();
    render(
      <MemoryRouter
        initialEntries={["/today", "/discover/species/a1?view=catalog&q=ficus"]}
        initialIndex={1}
      >
        <Routes>
          <Route path="/discover/species/:pageId" element={<Next tab="collection" />} />
          <Route path="/collection/species/:pageId" element={<Next tab="collection" />} />
        </Routes>
        <Where />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(where()).toBe("/collection/species/a2 PUSH");
    expect(screen.getByTestId("state").textContent).not.toContain("keepFocus");
  });

  it("US-QS-32 from 1024 px a page opened from a place that is no tab (Heute) is a step too, with no part of that address", async () => {
    setViewportWidth(1280);
    render(
      <MemoryRouter initialEntries={["/today?tasks=watering"]}>
        <Routes>
          <Route path="/today" element={<Next tab="collection" />} />
          <Route path="/collection/species/:pageId" element={<Next tab="collection" />} />
        </Routes>
        <Where />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(where()).toBe("/collection/species/a2 PUSH");
  });

  it("US-QS-32 below 1024 px the page is a page of its own: a step that pushes, with no part of the list in its address and the focus moving to it", async () => {
    setViewportWidth(768);
    render(listApp("/collection?view=species&sort=difficulty"));
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(where()).toBe("/collection/species/a2 PUSH");
    expect(screen.getByTestId("state").textContent).not.toContain("keepFocus");
  });

  it("US-QS-32 below 1024 px a page opened from a layer replaces the layer's entry, so Back lands on the list and not on the layer (SG-NAV-05)", async () => {
    setViewportWidth(768);
    render(listApp("/collection?view=species&sheet=filter"));
    await userEvent.click(screen.getByRole("button", { name: "weiter" }));
    expect(where()).toBe("/collection/species/a2 REPLACE");
  });
});
