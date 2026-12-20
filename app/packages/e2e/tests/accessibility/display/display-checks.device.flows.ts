import { expect, test } from "@playwright/test";
import { SCREENS } from "../../../support/display/one-screen/register";
import { checkFlow, flowFilesOf, loadFlows } from "../../../support/device-check/flow";

// Self-tests of the device check (US-DEV-01, issue 2504), part 1 (the flows of the folder): the folder loads with every flow named
// and on a screen of the register, and a flow file that breaks the rules is refused. Registered from
// display-checks.device.self.spec.ts. Pure: no browser, no server.

const SCREEN_IDS = SCREENS.map((s) => s.id);
/**
 * The flows of the folder (issue 2937 added the five navigation flows; issue 3008 the keyboard, offline and match flows), sorted by
 * name as loadFlows returns them.
 */
const FLOW_NAMES = [
  "archived-plant",
  "back-at-tab-start",
  "back-vs-chevron",
  "cold-start-restore",
  "collector-card-sources",
  "deck-reopens-at-last-card",
  "empty-address-fallback",
  "friend-request",
  "friends-unlock-tap",
  "growth-line-after-measure",
  "import-result-d234",
  "keyboard-care-profile-sheet",
  "keyboard-equipment-sheet",
  "keyboard-light-sheet",
  "keyboard-measure-sheet",
  "keyboard-profile-sheet",
  "location-delete-undo",
  "match-yes-line",
  "offline-layer",
  "offline-pages",
  "offline-sheet",
  "password-reset-view",
  "plant-archive-reason",
  "plant-create-step-two",
  "rest-period-hint",
  "sign-in-keyboard",
  "sign-up-view",
  "swap-request-focus",
  "switched-off-functions",
  "undo-show-all",
  "water-plant",
  "wish-bought-device",
  "zone-delete",
];

/** The flows of the folder: registered by display-checks.device.self.spec.ts. */
export function flowFolderSelfTests(): void {
  test.describe("US-DEV-01 self-test: the flows of the folder", () => {
    test("US-DEV-01 the flows folder loads: every flow has a kebab name and a screen of the register", async () => {
      const flows = await loadFlows();
      expect(flows.map((f) => f.name)).toEqual(FLOW_NAMES);
      for (const flow of flows) expect(SCREEN_IDS).toContain(flow.screen);
      expect(flowFilesOf().length).toBe(FLOW_NAMES.length);
    });

    test("US-DEV-01 a flow file that names an unknown screen, has no run or a bad name is refused", () => {
      const run = async () => undefined;
      expect(() =>
        checkFlow("x.flow.ts", { name: "x", title: "x", screen: "nowhere", run }, SCREEN_IDS),
      ).toThrow('opens screen "nowhere"');
      expect(() =>
        checkFlow("x.flow.ts", { name: "x", title: "x", screen: "today" }, SCREEN_IDS),
      ).toThrow("defineFlow");
      expect(() =>
        checkFlow("x.flow.ts", { name: "Not Kebab", title: "x", screen: "today", run }, SCREEN_IDS),
      ).toThrow("kebab");
    });
  });
}
