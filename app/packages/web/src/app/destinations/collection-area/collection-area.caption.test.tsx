// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { CollectionArea } from "./collection-area";

type Host = {
  onCaption: (text: string | null) => void;
  onSettled?: () => void;
};

// The modes are their own parts: here a mode is its name and the host it was handed, so the test says what the mode reports
// and when. A real mode reports from an effect, after its request has an outcome.
const seen = vi.hoisted(() => ({ hosts: [] as { view: string; host: unknown }[] }));
vi.mock("./wiring/area-modes/area-modes", () => ({
  ModeBody: (props: { view: string; host: unknown }) => {
    seen.hosts.push({ view: props.view, host: props.host });
    return <p data-testid="mode">{props.view}</p>;
  },
}));

beforeEach(() => {
  window.localStorage.clear();
  seen.hosts.length = 0;
  setViewportWidth(1280);
});
afterEach(cleanup);

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

/** The host the area handed to the mode of `view` last. */
const hostOf = (view: string): Host => {
  const found = [...seen.hosts].reverse().find((h) => h.view === view);
  if (!found) throw new Error(`no mode of ${view} was shown`);
  return found.host as Host;
};
const reserve = () => document.querySelector("[data-caption-reserve]");

describe("US-QS-32 · SG-STATE-02 the reserve of the count line lasts only until the mode has an outcome (issue 1910)", () => {
  it("US-QS-32 while the mode has not reported anything the empty line stands under the title, so the count does not push the list", async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
    expect(reserve()).not.toBeNull();
  });

  it("US-QS-32 the reported count takes the place of the reserve", async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
    act(() => hostOf("plants").onCaption("3 Pflanzen"));
    expect(reserve()).toBeNull();
    expect(screen.getByText("3 Pflanzen")).toBeTruthy();
  });

  it("US-QS-32 a mode that is settled without a count (an empty wishlist, a failed load) leaves no empty line: the head is as tall as its content", async () => {
    renderAt("/collection?view=wishlist");
    await screen.findByTestId("mode");
    expect(reserve()).not.toBeNull();
    act(() => hostOf("wishlist").onSettled?.());
    expect(reserve()).toBeNull();
    // Only the title row and the switch stand in the head: no count line, no hidden stand-in (F-0112).
    const head = screen.getByRole("heading", { level: 1, name: "Sammlung" }).closest("header, div");
    expect(head?.querySelector("p")).toBeNull();
    expect(screen.queryByTestId("view-stand-in")).toBeNull();
  });

  it("US-QS-32 a mode that takes its count back (its list goes away) is not settled any more: the empty line is back until it reports again", async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
    act(() => hostOf("plants").onCaption("3 Pflanzen"));
    act(() => hostOf("plants").onCaption(null));
    expect(screen.queryByText("3 Pflanzen")).toBeNull();
    expect(reserve()).not.toBeNull();
  });

  it("US-QS-32 a settled mode asks nothing twice: settling again changes nothing", async () => {
    renderAt("/collection?view=wishlist");
    await screen.findByTestId("mode");
    act(() => hostOf("wishlist").onSettled?.());
    act(() => hostOf("wishlist").onSettled?.());
    expect(reserve()).toBeNull();
  });

  it("US-QS-32 choosing another mode brings the empty line back at once, before that mode reports, and the count of the mode before is gone", async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
    act(() => hostOf("plants").onCaption("3 Pflanzen"));
    await userEvent.click(screen.getByRole("button", { name: "Wünsche" }));
    expect(screen.getByTestId("mode").textContent).toBe("wishlist");
    expect(screen.queryByText("3 Pflanzen")).toBeNull();
    expect(reserve()).not.toBeNull();
  });

  it("US-QS-32 a late report of the mode that went away does not count for the mode that is shown: neither its count nor its settling", async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
    const before = hostOf("plants");
    await userEvent.click(screen.getByRole("button", { name: "Wünsche" }));
    act(() => before.onCaption("4 Pflanzen"));
    act(() => before.onSettled?.());
    expect(screen.queryByText("4 Pflanzen")).toBeNull();
    expect(reserve()).not.toBeNull();
  });

  it("US-QS-32 the clean-up of the mode before, which runs after the new mode has settled, does not bring the empty line back", async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
    const before = hostOf("plants");
    act(() => before.onCaption("3 Pflanzen"));
    await userEvent.click(screen.getByRole("button", { name: "Wünsche" }));
    act(() => hostOf("wishlist").onSettled?.());
    act(() => before.onCaption(null));
    expect(reserve()).toBeNull();
  });

  it("US-QS-32 Geräte and Wünsche that settle in the first moment do not show the empty line even for one frame after the switch", async () => {
    renderAt("/collection?view=equipment");
    await screen.findByTestId("mode");
    act(() => hostOf("equipment").onCaption("2 Geräte"));
    await userEvent.click(screen.getByRole("button", { name: "Arten" }));
    // The species mode has not reported: the line is reserved, not absent.
    expect(reserve()).not.toBeNull();
    act(() => hostOf("species").onCaption("5 Arten gefangen"));
    expect(reserve()).toBeNull();
  });
});
