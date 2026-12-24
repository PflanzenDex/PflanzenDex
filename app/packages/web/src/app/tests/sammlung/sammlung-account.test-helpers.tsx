import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect } from "vitest";
import { CollectionArea } from "../../destinations/collection-area/collection-area";
import { AnnouncerProvider } from "../../../shared/platform/announcer/announcer";

/** What the tests of the Sammlung do and expect on the screen (US-QS-32). */
export { stubServer } from "./sammlung-server.test-helpers";

export const renderAt = (path: string, onAdd: () => void = () => {}) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={onAdd} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

export const switcher = () => screen.getByRole("group", { name: "Ansicht der Sammlung" });

/** Nothing stands between the title and the switch: the switch is the first thing of the column under the title row. */
export function expectSwitchRightUnderTitle() {
  const column = document.querySelector("[data-title-row]")?.nextElementSibling;
  expect(column?.firstElementChild?.contains(switcher())).toBe(true);
}

/** A no-break space between a number and its noun reads as a space (SG-TYPE-07). */
const spaced = (text: string) => text.replaceAll(/\s/g, " ");

const COUNTED = /\b(\d+)\s(Pflanzen|Arten|Wünsche)\b/;

/** The list's heading holds the count, it stands below the switch and no other text repeats it. */
export async function expectHeading(name: string) {
  const heading = await screen.findByRole("heading", { name: (found) => spaced(found) === name });
  expect(
    switcher().compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const [, number] = /· (\d+)/.exec(name) ?? [];
  expect(screen.getAllByText((text) => COUNTED.exec(text)?.[1] === number)).toHaveLength(1);
}

/** The devices show their count in the row "Geräte" of the list (US-EQU-01), not under the title. */
export async function expectDeviceCount() {
  const row = await screen.findByRole("button", { name: /^Geräte\s*1\sGerät/ });
  expect(switcher().compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByText(/^1\sGerät$/)).toHaveLength(1);
}

/** The buttons of the title row in their order: the trailing actions of the bar (SG-HEAD-05). */
export const barButtons = () =>
  within(document.querySelector<HTMLElement>("[data-title-row]") as HTMLElement).queryAllByRole(
    "button",
  );

/** The accessible names of those buttons, in their order. */
export const barNames = () =>
  barButtons().map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim() ?? "");

/** The modes are lazy parts of the app; loading them first keeps the waits of a test to the data (issue 444). */
export const loadModes = () =>
  Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../pokedex/pokedex-page/pokedex-page"),
    import("../../../wishlist/wishlist-page/wishlist-page"),
    import("../../../collection/other-pages/difficulty-page/difficulty-page"),
    import("../../../care/phases/care-phases-page/care-phases-page"),
    import("../../../equipment/equipment-page/equipment-page"),
  ]);
