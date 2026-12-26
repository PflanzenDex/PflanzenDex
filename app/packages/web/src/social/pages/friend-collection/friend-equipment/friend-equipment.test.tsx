// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, describe, it, expect } from "vitest";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { yieldedEntries } from "@/shared/patterns/navigation/page-header/header-row/bar-text-action/bar-text-action";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "../../../social.de.json";
import { friendEquipmentAction } from "./friend-equipment";
import { FriendEquipmentSkeleton } from "./friend-equipment.skeleton";

afterEach(cleanup);

describe("US-QS-14 issue 1697 · the devices of a friend show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <FriendEquipmentSkeleton label={table["equipment.loading"]} />,
      table["equipment.loading"],
    ));
});

/** The address the keeper is on, so a test sees where the menu entry leads (US-QS-32). */
const Where = () => <span data-testid="where">{useLocation().pathname}</span>;

/** The menu "Mehr" of the top bar with the entry of "Geräte" that the bar hands over when it has no room for the button. */
function MoreMenu() {
  const navigate = useNavigate();
  return <Menu label="Mehr" items={yieldedEntries([friendEquipmentAction("f1", navigate)])} />;
}

describe("US-EQU-12 · US-QS-15 · SG-HEAD-04 'Geräte' without room in the top bar is an entry of 'Mehr' that opens the friend's devices", () => {
  it("US-EQU-12 · US-QS-15 · SG-HEAD-04 choosing 'Geräte' in 'Mehr' opens the devices page of that friend", async () => {
    render(
      <MemoryRouter initialEntries={["/friends/f1"]}>
        <MoreMenu />
        <Where />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Geräte" }));
    expect(screen.getByTestId("where").textContent).toBe("/friends/f1/devices");
  });
});
