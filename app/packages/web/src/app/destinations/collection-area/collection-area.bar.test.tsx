// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { AddAction } from "@/shared/patterns/navigation/page-header/add-action/add-action";
import type { ReportActions } from "@/shared/patterns/navigation/page-header/add-action/add-action";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { CollectionArea } from "./collection-area";

type Host = { onActions: ReportActions };

// The modes are their own parts: here a mode is its name and the host it was handed, so the test says what the mode reports
// and when. A real mode reports before the paint, once it is mounted. While `wait` holds, the code of the mode is on its way.
const seen = vi.hoisted(() => ({ hosts: [] as { view: string; host: unknown }[], wait: false }));
vi.mock("./wiring/area-modes/area-modes", () => ({
  ModeBody: (props: { view: string; host: unknown }) => {
    if (seen.wait) throw new Promise<void>(() => {});
    seen.hosts.push({ view: props.view, host: props.host });
    return <p data-testid="mode">{props.view}</p>;
  },
}));

beforeEach(() => {
  window.localStorage.clear();
  seen.hosts.length = 0;
  seen.wait = false;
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

const titleRow = () => document.querySelector<HTMLElement>("[data-title-row]") as HTMLElement;
const barNames = () =>
  within(titleRow())
    .queryAllByRole("button")
    .map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim());
const reported = (label: string): PageActions => [<AddAction key="add" label={label} />];

describe("US-QS-32 · SG-HEAD-05 the bar of the area and what stands under it (issue 3070)", () => {
  it.each(["plants", "species", "wishlist", "equipment"])(
    "US-QS-32 %s: the switch stands directly under the title, before and after the mode reports",
    async (view) => {
      renderAt(`/collection?view=${view}`);
      await screen.findByTestId("mode");
      const column = () => titleRow().nextElementSibling;
      const first = () => column()?.firstElementChild;
      const switcher = () => screen.getByRole("group", { name: "Ansicht der Sammlung" });
      expect(first()?.contains(switcher())).toBe(true);
      act(() => hostOf(view).onActions(reported("Pflanze anlegen")));
      expect(first()?.contains(switcher())).toBe(true);
    },
  );

  it('US-QS-32 what the mode reports stands after "Ansicht", so "+" is the last item of the bar', async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
    act(() => hostOf("plants").onActions(reported("Pflanze anlegen")));
    expect(barNames()).toEqual(["Ansicht", "Pflanze anlegen"]);
  });

  it("US-QS-32 a mode that reports nothing (an empty list) leaves the menu alone in the bar", async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
    expect(barNames()).toEqual(["Ansicht"]);
  });

  it("US-QS-32 another view starts without the actions of the one before it", async () => {
    renderAt("/collection?view=equipment");
    await screen.findByTestId("mode");
    act(() => hostOf("equipment").onActions(reported("Gerät erfassen")));
    await userEvent.click(screen.getByRole("button", { name: "Wünsche" }));
    expect(screen.getByTestId("mode").textContent).toBe("wishlist");
    expect(barNames()).toEqual([]);
  });

  it('US-QS-32 · SG-STATE-02 while the code of a view is on its way only the room of "+" stands in the bar, so nothing moves when the menu comes', () => {
    seen.wait = true;
    renderAt("/collection?view=plants");
    expect(barNames()).toEqual([]);
    expect(titleRow().querySelectorAll(".size-11")).toHaveLength(1);
  });

  it('US-QS-32 · US-WUN-03 the wishlist too keeps only the room of "+" while its code is on its way', () => {
    seen.wait = true;
    renderAt("/collection?view=wishlist");
    expect(titleRow().querySelectorAll(".size-11")).toHaveLength(1);
  });
});

describe('US-QS-32 · SG-HEAD-05 the menu never moves: it comes with the list, left of "+" (issue 3070)', () => {
  /** Reports what a mode would: its "+" (or nothing) and the state of its list. */
  const say = (status: "pending" | "ready" | "empty" | "error", add = status !== "empty") =>
    act(() => hostOf("plants").onActions(add ? reported("Pflanze anlegen") : null, status));

  const open = async () => {
    renderAt("/collection?view=plants");
    await screen.findByTestId("mode");
  };

  it('US-QS-32 loading: "+" alone, without "Ansicht"', async () => {
    await open();
    say("pending");
    expect(barNames()).toEqual(["Pflanze anlegen"]);
  });

  it('US-QS-32 loaded with entries: "Ansicht" and then "+"', async () => {
    await open();
    say("pending");
    say("ready");
    expect(barNames()).toEqual(["Ansicht", "Pflanze anlegen"]);
  });

  it('US-QS-32 loaded empty: "Ansicht" alone, in the last place', async () => {
    await open();
    say("pending");
    say("empty");
    expect(barNames()).toEqual(["Ansicht"]);
  });

  it('US-QS-32 failed: "Ansicht" and "+"; a retry shows "+" alone again', async () => {
    await open();
    say("pending");
    say("error");
    expect(barNames()).toEqual(["Ansicht", "Pflanze anlegen"]);
    say("pending");
    expect(barNames()).toEqual(["Pflanze anlegen"]);
  });

  it('US-QS-32 a list that loads again (another grouping) keeps "Ansicht" and "+" where they are', async () => {
    await open();
    say("ready");
    const menu = within(titleRow()).getByRole("button", { name: "Ansicht" });
    say("pending");
    expect(barNames()).toEqual(["Ansicht", "Pflanze anlegen"]);
    expect(within(titleRow()).getByRole("button", { name: "Ansicht" })).toBe(menu);
  });

  it('US-QS-32 an empty list that loads again keeps "Ansicht" alone', async () => {
    await open();
    say("empty");
    say("pending", true);
    expect(barNames()).toEqual(["Ansicht"]);
  });
});
