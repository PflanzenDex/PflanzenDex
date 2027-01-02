// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** The `src` folder, found from this file (app/tests). */
const SRC = fileURLToPath(new URL("../../", import.meta.url));

/**
 * The longest title that stands in the bar of a sheet. jsdom lays nothing out, so the length stands for the width.
 * Measured in Chromium at 360 px and 100 % text (issue 3321): beside "Abbrechen" and the confirming word the bar leaves
 * 116 px ("Erstellen") to 130 px ("Weiter") for the title. The titles of up to 14 characters in a bar measured 39 to
 * 120 px; of the titles of 15 characters and more (122 to 176 px) only the one listed below stood in the bar.
 */
const MAX_CHARS = 14;

/** Longer titles that were measured to stand in the bar. */
const LONGER: Record<string, string> = {
  "Art vorschlagen": "stands in the bar (123 px)",
};

/**
 * Every file that renders a `FormBar` ("Abbrechen" and the confirming action), with the message tables and keys of the
 * titles that can stand in its bar. A form on a page has no sheet title. A new bar names its title here.
 */
const BARS: Record<string, readonly (readonly [table: string, ...keys: string[]])[]> = {
  "account/operator/operator-cost/operator-cost.tsx": [
    ["account/operator/operator-numbers/operator-numbers", "sheet.title"],
  ],
  "account/settings-page/groups/form-groups/form-groups.tsx": [
    ["account/profile-page/profile-page", "title"],
    ["account/settings-page/settings-page", "layer.wishlist", "layer.light"],
  ],
  "app/flows/add-plant/add-plant.flow.tsx": [["app/flows/add-plant/add-plant", "title"]],
  "care/measure/measure-form/form-parts/form-parts.tsx": [
    ["care/measure/measure-page/measure-page", "title"],
  ],
  "care/plant-detail/plant-growth-page/reading-edit/reading-form/reading-form.tsx": [
    ["care/plant-detail/plant-growth-page/reading-edit/reading-edit", "sheet.title"],
  ],
  "care/plant-variegation/event-form/event-form.tsx": [
    ["care/plant-variegation/plant-variegation", "form.newTitle", "form.editTitle"],
  ],
  "care/treatments/treatment-page/move-treatment/move-treatment.tsx": [
    ["care/treatments/treatment-page/treatment-page", "move.title"],
  ],
  "care/treatments/planning/plan-layer/plan-form/plan-form.tsx": [
    ["care/treatments/planning/plan-layer/plan-layer", "layerTitle"],
  ],
  "catalog/proposal/step-parts/step-parts.tsx": [
    ["catalog/species-page/species-page", "propose.layer"],
    ["catalog/species-page/repropose/repropose", "layer"],
  ],
  "catalog/species-page/trade-name/trade-name.layer.tsx": [
    ["catalog/species-page/trade-name/trade-name", "layer"],
  ],
  "collection/care-profile/sections/care-profile-card/care-profile-card.tsx": [],
  "collection/markers/catch-date/catch-date-field/catch-date-field.tsx": [
    ["collection/markers/catch-date/catch-date-field/catch-date-field", "title"],
  ],
  "collection/markers/locate/light-zone-form/light-zone-form.tsx": [
    ["collection/markers/locate/light-zone-form/light-zone-form", "title"],
  ],
  "collection/markers/marker/marker-form/marker-form.tsx": [
    ["collection/markers/marker/marker-form/marker-form", "title"],
  ],
  "collection/markers/repot/repot-form/repot-form.tsx": [
    ["collection/markers/repot/repot", "form.titlePlant", "form.titleCutting"],
  ],
  "collection/markers/repot/repot-plan/pot-step/pot-form/pot-form.tsx": [
    ["collection/markers/repot/repot", "potStep.title"],
  ],
  "collection/plants-screen/plant-layers/plant-layer/plant-notes/notes-form/notes-form.tsx": [
    ["collection/plants-screen/plant-layers/plant-layer/plant-notes/plant-notes", "form.title"],
  ],
  "collection/specimens/create/create-form/create-form.tsx": [
    ["app/flows/add-plant/add-plant", "title"],
  ],
  "equipment/equipment-form/equipment-form.tsx": [
    ["equipment/equipment", "layers.new", "layers.edit"],
  ],
  "equipment/overviews/substrate-view/edit-layer/edit-layer.tsx": [
    ["equipment/overviews/substrate-view/substrate-view", "edit.title"],
  ],
  "light/shared/ui/form/form.tsx": [
    ["light/light", "lists.newZoneTitle", "lists.newLocation"],
    ["light/light", "zoneLayer.title", "locationLayer.title"],
  ],
  "monitoring/settings/settings-form/settings-form.tsx": [],
  "swap/parts/offer-form/offer-form.tsx": [["swap/swap", "exchange.offerSheet"]],
  "wishlist/wish-form/wish-form.tsx": [["wishlist/wishlist", "layers.newWish"]],
};

/** The files of `FormBar` and of `TaskFormEnd`, which draws the bar for the plant tasks: the forms that use them count. */
const DRAWS_THE_BAR = /^(shared\/ui\/form-bar|collection\/specimens\/cards\/parts\/parts\.tsx$)/;

function components(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return components(path);
    return /\.tsx$/.test(entry.name) && !/\.(test|stories)\.tsx$/.test(entry.name) ? [path] : [];
  });
}

const read = (file: string) => readFileSync(join(SRC, file), "utf8");

const TITLES = Object.values(BARS)
  .flat()
  .flatMap(([table, ...keys]) => {
    const messages = JSON.parse(read(`${table}.de.json`)) as Record<string, unknown>;
    return keys.map((key) => ({ key: `${table}.de.json ${key}`, title: messages[key] }));
  });

describe("US-QS-15 the title of a sheet stands in its bar (SG-SHEET-10)", () => {
  it("US-QS-15 · SG-SHEET-10 every file with a FormBar names the titles of its bar", () => {
    const rendering = components(SRC)
      .map((path) => relative(SRC, path).split(sep).join("/"))
      .filter(
        (file) => !DRAWS_THE_BAR.test(file) && /<(FormBar|TaskFormEnd)[\s/>]/.test(read(file)),
      )
      .sort();
    expect(rendering).toEqual(Object.keys(BARS).sort());
  });

  it("US-QS-15 · SG-SHEET-10 every title in a bar names only the object, so it stays short", () => {
    const long = TITLES.filter(({ title }) => {
      if (typeof title !== "string") return true;
      return title.length > MAX_CHARS && !(title in LONGER);
    });
    expect(long).toEqual([]);
  });

  it("US-QS-15 · SG-SHEET-10 every longer title that is allowed still stands in a bar", () => {
    const longer = new Set(
      TITLES.map(({ title }) => String(title)).filter((title) => title.length > MAX_CHARS),
    );
    expect(Object.keys(LONGER).filter((title) => !longer.has(title))).toEqual([]);
  });
});
