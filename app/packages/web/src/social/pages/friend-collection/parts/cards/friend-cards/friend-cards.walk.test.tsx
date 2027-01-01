// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { FriendCard } from "@pflanzendex/core";
import { walkOrderOf, walkRowId } from "@/shared/patterns/navigation/walk/walk-order";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { createQueryClient } from "../../../../../../shared/data";
import { FriendCards } from "./friend-cards";

/** The order the row passed to the page it opened. */
function Passed() {
  const { state } = useLocation();
  return <span data-testid="order">{JSON.stringify(walkOrderOf(state))}</span>;
}

const card = (
  speciesId: string | null,
  speciesGerman: string,
  iHave: boolean | null,
): FriendCard => ({
  speciesId,
  speciesLatin: `Latin ${speciesGerman}`,
  speciesGerman,
  specimens: 1,
  cuttings: 0,
  firstCaught: null,
  iHave,
  photo: null,
  imageUrl: null,
});
const CARDS = [
  card("sp-zebra", "Zebrapflanze", true),
  card("sp-aloe", "Aloe", false),
  card(null, "Eigenzucht", null),
  card("sp-efeu", "Efeutute", false),
];

const open = (cards: readonly FriendCard[] = CARDS) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AnnouncerProvider>
        <MemoryRouter>
          <Passed />
          <FriendCards
            name="Anna"
            friendId="f1"
            cards={cards}
            api="http://api"
            token={async () => "tok"}
          />
        </MemoryRouter>
      </AnnouncerProvider>
    </QueryClientProvider>,
  );
const passed = () => JSON.parse(screen.getByTestId("order").textContent ?? "null") as string[];
const choose = (name: RegExp) => userEvent.click(screen.getByRole("link", { name }));

afterEach(cleanup);

describe("US-QS-34 the species rows of a friend's collection pass their order to the species page", () => {
  it("US-QS-34 only the rows with a page are passed, in the shown order", async () => {
    open();

    await choose(/Aloe/);

    expect(passed()).toEqual(["sp-zebra", "sp-aloe", "sp-efeu"]);
    expect(document.getElementById(walkRowId("sp-aloe"))).not.toBeNull();
  });

  it("US-QS-34 a filter narrows the order to the shown species", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: "Fehlen dir" }));

    await choose(/Efeutute/);

    expect(passed()).toEqual(["sp-aloe", "sp-efeu"]);
  });

  it("US-QS-34 a species on several rows has its row id once, on the first shown one", async () => {
    const rowsOfAloe = () => document.querySelectorAll(`[id="${walkRowId("sp-aloe")}"]`);
    open([...CARDS, card("sp-aloe", "Zwergaloe", true)]);

    expect(rowsOfAloe()).toHaveLength(1);
    expect(rowsOfAloe()[0]?.textContent).toContain("Latin Aloe");

    await userEvent.click(screen.getByRole("button", { name: "Hast du auch" }));

    expect(rowsOfAloe()).toHaveLength(1);
    expect(rowsOfAloe()[0]?.textContent).toContain("Latin Zwergaloe");
  });
});
