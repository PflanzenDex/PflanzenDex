import { KEEPER_SWITCH_IDS } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";

/**
 * How each keeper switch keeps its recorded facts visible or names them (US-ONB-09, P-12, F-0386). A new switch must be added
 * here with its rule, so none switches off facts without a decision where they stay:
 * - `visible`: the facts stay in their fixed place, read only (leaf log and variegation events in "Verlauf", repot planner in
 *   "Überblick").
 * - `counted`: the row in "Funktionen" names the count from an existing read (`useKeptLines`).
 * - `line`: the row says in one fixed line what stays (discover, achievements).
 * - `none`: the switch holds no recorded fact of its own (QR labels are derived, the CSV import writes ordinary plants, the
 *   batch page writes ordinary watering and fertilizing entries, AI access is a permission).
 */
const KEPT = {
  leaf_log: "visible",
  variegation: "visible",
  repot_planner: "visible",
  wishlist: "counted",
  equipment: "counted",
  friends: "counted",
  discover: "line",
  achievement_views: "line",
  pot_labels: "none",
  csv_import: "none",
  batch_actions: "none",
  ai_access: "none",
} as const satisfies Record<(typeof KEEPER_SWITCH_IDS)[number], string>;

describe("US-ONB-09 every keeper switch says where its facts stay", () => {
  it("US-ONB-09 the rule list holds exactly the keeper switches of the registry", () => {
    expect(Object.keys(KEPT).sort()).toEqual([...KEEPER_SWITCH_IDS].sort());
  });
});
