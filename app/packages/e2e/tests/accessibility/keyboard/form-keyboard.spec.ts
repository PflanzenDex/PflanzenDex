import type { Locator, Page } from "@playwright/test";
import { DEFAULT_DEVICES, emulatedOf, type Device } from "../../../support/device-check/device";
import {
  expect,
  layerOf,
  openFirstPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../../../support/fixtures";
import { newPlantAction } from "../../../support/new-plant";
import { barOf, holdsPlace } from "./form-bar.checks";

// US-QS-32 (issue 2945, FX-36 rest, SG-FORM-02, WCAG 2.4.11): with the keyboard open, the focused field and the actions of a form
// stay in the visible window. The forms: "Messen", "Pflanze umtopfen", and the two of issue 1895: "Fangdatum korrigieren" and step 1
// of "Art vorschlagen". Each is a sheet on a phone with its actions in the top bar above the scroll region, so no bar lies at the
// bottom: the field, with its focus ring, must be in the part of the window the keyboard leaves. The emulation is the one of
// `expectKeyboardCase` (form-bar.checks.ts), as on Android Chrome; iOS Safari pans the visual viewport (a job of the device check).

/** The height an open keyboard takes from the window. */
const KEYBOARD = 300;

/** A control the keeper can type into or pick from, inside the layer. */
const FIELDS = "input:not([type='hidden']):visible, select:visible, textarea:visible";

/** Where the focus ring of a focused field reaches beyond its box: its outline with offset and its widest shadow. */
const ringOf = (field: Locator): Promise<number> =>
  field.evaluate((el) => {
    const style = getComputedStyle(el);
    const outline =
      style.outlineStyle === "none"
        ? 0
        : parseFloat(style.outlineWidth) + Math.max(parseFloat(style.outlineOffset), 0);
    // The lengths of an outer shadow (offsets, blur, spread): the widest of them is the reach beyond the box.
    const lengths = style.boxShadow.includes("inset")
      ? []
      : style.boxShadow
          .split(/[\s,()]+/)
          .filter((part) => part.endsWith("px"))
          .map((part) => Math.abs(parseFloat(part)));
    return Math.ceil(Math.max(outline, ...lengths));
  });

/** What the browser shows of the focused field and of the bar's two actions, in window coordinates. */
async function seen(page: Page, field: Locator) {
  const { cancel, confirm, bar } = barOf(page);
  const ring = await ringOf(field);
  const [box, barBox, cancelBox, confirmBox, region, window] = await Promise.all([
    field.boundingBox(),
    bar.boundingBox(),
    cancel.boundingBox(),
    confirm.boundingBox(),
    field.evaluate((el) => {
      const r = el.closest("[data-scroll-region]")?.getBoundingClientRect();
      return r ? { top: r.top, bottom: r.bottom } : null;
    }),
    page.evaluate(() => ({ h: innerHeight })),
  ]);
  if (!box || !barBox || !cancelBox || !confirmBox) throw new Error("a part of the form is gone");
  const top = region?.top ?? barBox.y + barBox.height;
  const bottom = region?.bottom ?? window.h;
  return {
    // The ring of the field is inside the part of the window the field is shown in: nothing cuts it, no bar lies on it.
    ringInside: box.y - ring >= top - 0.5 && box.y + box.height + ring <= bottom + 0.5,
    underBar: box.y < barBox.y + barBox.height - 0.5,
    actionsInside: [cancelBox, confirmBox].every((b) => b.y >= -0.5 && b.y + b.height <= window.h),
  };
}

/** Puts the keyboard up with the field in focus: the field takes the focus in the full window, then the window loses 300 px. */
async function keyboardUp(page: Page, phone: { width: number; height: number }, field: Locator) {
  await page.setViewportSize(phone);
  await holdsPlace(barOf(page).bar);
  await field.scrollIntoViewIfNeeded();
  await field.focus();
  await page.setViewportSize({ width: phone.width, height: phone.height - KEYBOARD });
  await holdsPlace(barOf(page).bar);
}

/**
 * The field in focus with the keyboard up: the browser scrolls it into view in the layout that is there, and a sheet needs a moment
 * for its new height, so the field takes the focus again until the layout holds (issue 2535, as `expectKeyboardCase`).
 */
async function expectFieldAboveKeyboard(page: Page, field: Locator, what: string) {
  await expect
    .poll(
      async () => {
        await field.blur();
        await field.focus();
        return seen(page, field);
      },
      { message: `${what}: the field and the actions stay in the window above the keyboard` },
    )
    .toEqual({ ringInside: true, underBar: false, actionsInside: true });
}

type Form = {
  name: string;
  /** The name of the layer the form opens in. */
  layer: string;
  open: (page: Page, plant: string) => Promise<void>;
};

/**
 * The forms of the check: "Messen" and "Pflanze umtopfen" (issue 2945), and the forms that the issue folds in from issue 1895: the
 * correction of the catch date (a numeric keyboard covered both buttons) and the first step of "Art vorschlagen" (the keyboard
 * covered "Weiter"). All four are a sheet at full height below 768 px, with the bar's actions in the sheet's top bar.
 */
const FORMS: Form[] = [
  {
    name: "Messen",
    layer: "Messen",
    open: async (page, plant) => {
      await page.goto(plant);
      await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
      await page.getByRole("button", { name: /^Messen: / }).click();
    },
  },
  {
    name: "Pflanze umtopfen",
    layer: "Pflanze umtopfen",
    open: async (page, plant) => {
      await page.goto(plant);
      await page.getByRole("tab", { name: "Pflege" }).click();
      await page.getByRole("button", { name: "Umtopfen eintragen" }).click();
    },
  },
  {
    name: "Fangdatum korrigieren",
    layer: "Fangdatum korrigieren",
    open: async (page, plant) => {
      await page.goto(plant);
      await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
      await page.getByRole("button", { name: "Mehr", exact: true }).click();
      await page.getByRole("menuitem", { name: "Fangdatum ändern" }).click();
    },
  },
  {
    name: "Art vorschlagen",
    layer: "Art vorschlagen",
    open: async (page) => {
      // The sheet of the form before stays open over its page: the page is left first.
      await page.goto("/collection");
      await page.getByRole("link", { name: "Entdecken", exact: true }).click();
      await page.getByRole("button", { name: "Katalog" }).click();
      await page.getByRole("button", { name: "Art vorschlagen" }).first().click();
    },
  },
];

/**
 * The plant of a species of its own: its page is the plant's address, where the forms of a plant open. The save ends on the list
 * or on the plant's page, so the check waits for the announcement and opens the plant from the list.
 */
async function startWithPlant(page: Page): Promise<string> {
  await proposeSpecies(page, uniqueLatin("Echeveria"));
  await newPlantAction(page).click();
  await expect(page.getByText(/ist angelegt/)).toBeAttached({ timeout: 30_000 });
  await page.goto("/collection");
  await openFirstPlant(page);
  return page.url();
}

/** Opens the form in the full window and puts the keyboard up on each of its fields, in their order. */
async function checkForm(page: Page, form: Form, phone: Device, plant: string) {
  await page.setViewportSize(phone);
  await form.open(page, plant);
  const dialog = layerOf(page, form.layer);
  // The form loads its data first: it has its fields once the first is there.
  await expect(dialog.locator(FIELDS).first()).toBeVisible({ timeout: 30_000 });
  const count = await dialog.locator(FIELDS).count();
  // The fields in their order: a field left empty shows its message when the next one takes the focus, which moves the
  // fields below it (the case of "Datum" after an empty "Messwert").
  for (let i = 0; i < count; i++) {
    const field = dialog.locator(FIELDS).nth(i);
    await keyboardUp(page, phone, field);
    await expectFieldAboveKeyboard(page, field, `${form.name}, field ${i + 1}, ${phone.width} px`);
  }
}

test.describe("US-QS-32 with the keyboard open, the field and the actions of a form stay visible (SG-FORM-02)", () => {
  for (const id of DEFAULT_DEVICES) {
    const phone = emulatedOf(id);
    if (!phone) continue;
    test(`US-QS-32 on the ${phone.label} the forms keep each field and 'Abbrechen' and the confirming action above the keyboard`, async ({
      page,
      account,
    }, info) => {
      test.skip(info.project.name !== "mobil", "a phone rule: the desktop project has the dialog");
      test.setTimeout(600_000);
      await signIn(page, account);
      const plant = await startWithPlant(page);
      for (const form of FORMS) {
        await test.step(`${form.name}, ${phone.width} px`, () =>
          checkForm(page, form, phone, plant));
      }
    });
  }
});
