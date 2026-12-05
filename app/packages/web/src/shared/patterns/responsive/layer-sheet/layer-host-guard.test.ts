// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** The `src` folder, found from this file (shared/patterns/responsive/layer-sheet). */
const SRC = fileURLToPath(new URL("../../../../", import.meta.url));

const AREA = "app/destinations";
const COLLECTION = `${AREA}/collection-area/collection-area.tsx`;
const DISCOVER = `${AREA}/discover-area/discover-area.tsx`;
const TODAY = `${AREA}/today-area/today-area.tsx`;
const PROFILE = `${AREA}/collection-area/hand-over-routes/hand-over-routes.tsx`;
const ACCOUNT = `${AREA}/account-area/account-area.tsx`;

/**
 * Every file that renders a `LayerSheet`, with the frames (files that render a `LayerHost`) its panes land in. A layer in
 * a new file must name its frames here, and every named frame must render a `LayerHost` (US-QS-15, DS-59): a layer
 * outside a frame would stack below the list from 1024 px. The runtime check is the test "US-QS-15 every destination opens
 * its layer in its frame" in app.test.tsx.
 */
const PANE_FRAMES: Record<string, readonly string[]> = {
  "account/operator/operator-page/operator-page.tsx": [
    "account/operator/operator-page/operator-page.tsx",
  ],
  "account/settings-page/settings-page.tsx": ["account/settings-page/settings-page.tsx"],
  "shared/patterns/responsive/layer-sheet/layer-part/layer-part.tsx": [ACCOUNT],
  "app/flows/add-plant/add-plant.tsx": [COLLECTION],
  "app/flows/onboarding/function-overview/function-layer/function-layer.tsx": [ACCOUNT],
  "catalog/review/review-layer/review-layer.tsx": ["catalog/review/review-page/review-page.tsx"],
  "catalog/search-view/search-filters/search-filters.tsx": [DISCOVER],
  "catalog/species-page/species-page.tsx": [DISCOVER, COLLECTION, PROFILE],
  "collection/other-pages/difficulty-page/difficulty-page.tsx": [COLLECTION],
  "care/measure/measure-page/course-layer/course-layer.tsx": [COLLECTION],
  "collection/plants-screen/plant-layers/plant-layer/plant-care-tab/plant-care-tab.tsx": [
    COLLECTION,
  ],
  "collection/plants-screen/plant-layers/plant-layer/plant-notes/plant-notes.tsx": [COLLECTION],
  "collection/plants-screen/plant-layers/plant-layer/plant-layer.tsx": [COLLECTION],
  "collection/plants-screen/plant-layers/plant-layers.tsx": [COLLECTION],
  "app/destinations/today-area/today-area.tsx": [TODAY],
  "collection/plants-screen/plant-layers/view-layer/view-layer.tsx": [COLLECTION],
  "equipment/equipment-page/equipment-screen/item-layer/item-layer.tsx": [COLLECTION],
  "equipment/equipment-page/equipment-screen/layers/equipment-layers/equipment-layers.tsx": [
    COLLECTION,
  ],
  "pokedex/pokedex-browse/browse-layers/browse-layers.tsx": [COLLECTION],
  "pokedex/pokedex-cards/collector-cards-layer/collector-cards-layer.tsx": [COLLECTION],
  "pokedex/pokedex-page/pokedex-page.tsx": [COLLECTION],
  "care/treatments/planning/plan-layer/plan-layer.tsx": [TODAY],
  "light/views/light-view/light-layers/light-layers.tsx": [COLLECTION],
  "light/zones/location-layer/location-layer.tsx": [COLLECTION],
  "light/zones/zone-layer/zone-layer.tsx": [COLLECTION],
  "app/flows/unlock/locked-rows/collapsed-rows/collapsed-rows.tsx": [TODAY],
  "social/feed/friends-news/friends-news.tsx": [TODAY],
  "achievements/anniversaries/anniversary-tile/anniversary-tile.tsx": [TODAY],
  "social/pages/friends-page/friend-layers/layer/layer.tsx": [
    "social/pages/friends-page/friends-page.tsx",
  ],
  "today/today-page/today-page.tsx": [TODAY],
  "social/pages/friend-collection/friend-collection.tsx": [
    "social/pages/friend-collection/friend-collection.tsx",
  ],
  "social/pages/friend-collection/parts/friend-end/friend-end.tsx": [
    "social/pages/friend-collection/friend-collection.tsx",
  ],
  "swap/pages/exchange/exchange.tsx": ["swap/pages/exchange/exchange.tsx"],
  "wishlist/wishlist-page/layers/wishlist-layers/wishlist-layers.tsx": [COLLECTION],
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    const component = /\.tsx$/.test(entry.name) && !/\.(test|stories)\.tsx$/.test(entry.name);
    return component ? [path] : [];
  });
}

const rel = (path: string) => relative(SRC, path).split(sep).join("/");
const read = (file: string) => readFileSync(join(SRC, file), "utf8");

describe("LayerHost guard (US-QS-15)", () => {
  it("US-QS-15 every file that renders a LayerSheet is listed with the frames its panes land in", () => {
    const rendering = sourceFiles(SRC)
      .map(rel)
      .filter((file) => /<LayerSheet[\s/>]/.test(read(file)))
      .sort();
    expect(rendering).toEqual(Object.keys(PANE_FRAMES).sort());
  });

  it("US-QS-15 every frame named for a layer renders a LayerHost", () => {
    const frames = new Set(Object.values(PANE_FRAMES).flat());
    for (const frame of frames) {
      expect(read(frame), frame).toMatch(/<LayerHost[\s>]/);
    }
  });

  // US-QS-15 (issue 1137): the one-screen gate (QG-U8) opens every layer; a layer missing from its register fails here.
  it("US-QS-15 every layer file is the layerFile of a screen in the register of the one-screen gate", () => {
    const register = JSON.parse(
      readFileSync(join(SRC, "../../e2e/support/display/screens.json"), "utf8"),
    ) as { id: string; layerFile?: string }[];
    const named = new Set(register.flatMap((s) => (s.layerFile ? [s.layerFile] : [])));
    expect(Object.keys(PANE_FRAMES).filter((file) => !named.has(file))).toEqual([]);
    expect([...named].filter((file) => !(file in PANE_FRAMES))).toEqual([]);
  });
});
