import type { Locator } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { addressCheck, boolCheck } from "../../check";
import { addressOf, addressReached, shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";

// US-BES-17, SG-NAV-05, SG-FORM-06 (issue 1979): "Messen" on the label page of a plant has its own history entry above the label
// (`/label/<id>?form=measure&plant=<id>`). System Back, "Abbrechen" and Escape return to the label page; a typed value asks first.
// The keeper opens the label of the first plant of the list as a direct link (a scan), the way the form is meant to be used.

const SHOW_MS = 10_000;
const BACK_MS = 5_000;
const PLANT = 'ul[aria-label="Pflanzen"] a[href^="/collection/plant/"]';

/** What the rounds share: the context, the two addresses and the parts of the page they look at. */
interface Scene {
  ctx: FlowContext;
  label: string;
  form: string;
  measure: Locator;
  value: Locator;
  question: Locator;
}

/** Waits for the address and judges it by name. */
async function reached(scene: Scene, name: string, address: string): Promise<void> {
  const { page, check } = scene.ctx;
  await addressReached(page, address, BACK_MS);
  check(addressCheck(name, address, await addressOf(page)));
}

/** Round 1: Messen opens the form on its own address; system Back drops it and shows the label. */
async function roundBack(scene: Scene): Promise<void> {
  const { page, check, shot } = scene.ctx;
  await scene.measure.click();
  await reached(scene, "Messen: the form has its own address", scene.form);
  check(
    boolCheck("Messen: the form is shown", await shownWithin(scene.value, SHOW_MS), "Messwert"),
  );
  await settle(page);
  await shot("form");
  await page.goBack({ timeout: BACK_MS }).catch(() => null);
  await reached(scene, "system Back: the label page", scene.label);
  check(boolCheck("system Back: Messen is shown", await shownWithin(scene.measure, SHOW_MS), ""));
}

/** Round 2: a typed value; system Back asks, and "Weiter bearbeiten" keeps the input. */
async function roundTyped(scene: Scene): Promise<void> {
  const { page, check, shot } = scene.ctx;
  await scene.measure.click();
  await scene.value.fill("44", { timeout: SHOW_MS });
  await page.goBack({ timeout: BACK_MS }).catch(() => null);
  const asked = await shownWithin(scene.question, SHOW_MS);
  check(boolCheck("typed value: system Back asks first", asked, asked ? "asked" : "no question"));
  check(addressCheck("typed value: the form stays", scene.form, await addressOf(page)));
  await shot("question");
  if (asked) await scene.question.getByRole("button", { name: "Weiter bearbeiten" }).click();
  const kept = await scene.value.inputValue().catch(() => "gone");
  check(boolCheck("Weiter bearbeiten: the input is kept", kept === "44", kept));
}

/** Round 3: "Abbrechen" with a typed value asks the same question; "Eingabe verwerfen" returns to the label. */
async function roundCancel(scene: Scene): Promise<void> {
  const { page, check } = scene.ctx;
  await page.getByRole("button", { name: "Abbrechen", exact: true }).click();
  const asked = await shownWithin(scene.question, SHOW_MS);
  check(boolCheck("typed value: Abbrechen asks first", asked, asked ? "asked" : "no question"));
  if (asked) await scene.question.getByRole("button", { name: "Eingabe verwerfen" }).click();
  await reached(scene, "Eingabe verwerfen: the label page", scene.label);
}

/** Round 4: Escape without input returns to the label page without a question. */
async function roundEscape(scene: Scene): Promise<void> {
  const { page, check } = scene.ctx;
  await scene.measure.click();
  await shownWithin(scene.value, SHOW_MS);
  await page.keyboard.press("Escape");
  await reached(scene, "Escape: the label page", scene.label);
  const open = await scene.question.isVisible().catch(() => false);
  check(boolCheck("Escape: no question", !open, open ? "asked" : "no dialog"));
}

export default defineFlow({
  name: "label-measure-back",
  title:
    "Messen auf der Etikett-Seite hat einen eigenen Verlaufseintrag: Zurück, Abbrechen und Escape führen zum Etikett, Eingabe fragt zuerst (US-BES-17, SG-NAV-05, SG-FORM-06)",
  screen: "collection-view-plants",
  async run(ctx) {
    const { page, base, check, shot } = ctx;
    const href = await page
      .locator(PLANT)
      .first()
      .getAttribute("href", { timeout: SHOW_MS })
      .catch(() => null);
    const id = href?.split("/").pop() ?? "";
    check(boolCheck("a plant of the list is found", id !== "", href ?? "no plant row"));
    if (id === "") return;
    const scene: Scene = {
      ctx,
      label: `/label/${id}`,
      form: `/label/${id}?form=measure&plant=${id}`,
      measure: page.getByRole("button", { name: "Messen", exact: true }),
      value: page.getByLabel(/^Messwert/),
      question: page.getByRole("dialog", { name: "Eingabe verwerfen?" }),
    };
    await page.goto(`${base}${scene.label}`);
    await settle(page);
    check(boolCheck("label: Messen is shown", await shownWithin(scene.measure, SHOW_MS), id));
    await shot("label");
    await roundBack(scene);
    await roundTyped(scene);
    await roundCancel(scene);
    await roundEscape(scene);
  },
});
