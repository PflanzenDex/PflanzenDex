// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LightView, type LightActions } from "../light-view";

const nothing = async () => null;
const actions: LightActions = {
  zoneCreate: nothing,
  zoneUpdate: nothing,
  zoneDelete: nothing,
  zoneRestore: nothing,
  defaults: nothing,
  locationCreate: nothing,
  locationUpdate: nothing,
  locationDelete: nothing,
  locationRestore: nothing,
  locationUsers: async () => ({ ok: true, value: [] }),
  zoneUsers: async () => ({ ok: true, value: [] }),
  zoneDerive: async () => ({ ok: true, value: { kind: "unknown", reason: "no_need" } }),
};

const BEFORE = "?view=plants";
const MANAGE = "?view=plants&manage=locations";

/** The address as text, and the Back of the browser. */
function History() {
  const { search } = useLocation();
  const navigate = useNavigate();
  return (
    <button type="button" data-testid="address" onClick={() => void navigate(-1)}>
      {search}
    </button>
  );
}

/** The management of the locations, one step after the plants. */
function show() {
  render(
    <MemoryRouter
      initialEntries={[`/collection${BEFORE}`, `/collection${MANAGE}`]}
      initialIndex={1}
    >
      <main>
        <LightView data={{ zones: [], locations: [] }} actions={actions} />
      </main>
      <History />
    </MemoryRouter>,
  );
}

const address = () => screen.getByTestId("address").textContent;
const back = () => userEvent.click(screen.getByTestId("address"));
const segment = (name: string) => screen.getByRole("button", { name });
const chosen = (name: string) => segment(name).getAttribute("aria-pressed") === "true";
const page = () => screen.getByRole("main");

describe("US-QS-34 · US-QS-19 the zones and the locations", () => {
  beforeEach(() => setViewportWidth(360));
  afterEach(cleanup);

  it("US-QS-34 · SG-TOUCH-07 below 768 px a sideways swipe moves between the two lists, without wrap", () => {
    show();
    swipeSideways(page());
    expect(chosen("Standorte (0)")).toBe(true);
    swipeSideways(page());
    expect(chosen("Standorte (0)")).toBe(true);
    swipeSideways(page(), "right");
    expect(chosen("Lichtzonen (0)")).toBe(true);
  });

  it("US-QS-34 from 768 px both lists stand side by side: a swipe changes nothing", () => {
    setViewportWidth(768);
    show();
    swipeSideways(page());
    expect(address()).toBe(MANAGE);
    act(() => setViewportWidth(360));
    swipeSideways(page());
    expect(address()).toContain("list=locations");
  });

  it("US-QS-34 · SG-NAV-05 a tap on a segment replaces the history entry: one Back leaves", async () => {
    show();
    await userEvent.click(segment("Standorte (0)"));
    expect(address()).toContain("list=locations");
    await back();
    expect(address()).toBe(BEFORE);
  });

  it("US-QS-34 · SG-NAV-05 a swipe replaces the history entry too: one Back leaves", async () => {
    show();
    swipeSideways(page());
    expect(address()).toContain("list=locations");
    await back();
    expect(address()).toBe(BEFORE);
  });
});
