import { settle } from "../../../display/one-screen/fit";
import { boolCheck, focusCheck } from "../../check";
import { focusOf, windowOf } from "../../check.page";
import { defineFlow } from "../../flow";
import { focusField, judgeAboveKeyboard, openKeyboard } from "./keyboard";

// FX-36 (issue 3008), US-BES-09: the page "Pflegeprofil" with the keyboard open keeps "Abbrechen", "Sichern" and the focused
// field in view: the bar of the form sticks at its top (SG-FORM-02). A page has no height of its own to keep, as a sheet has.
export default defineFlow({
  name: "keyboard-care-profile-page",
  title:
    'Tastatur offen auf der Seite "Pflegeprofil": Abbrechen, Sichern und das Feld bleiben sichtbar (FX-36)',
  screen: "collection-plants-care-profile",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    const form = page.locator("main");
    const field = form.getByRole("textbox").first();
    const full = await windowOf(page);
    await settle(page);
    const headings = await form.getByRole("heading", { level: 1, name: "Pflegeprofil" }).count();
    const fields = await form.getByRole("textbox").count();
    check(
      boolCheck(
        'keyboard: the page "Pflegeprofil" is shown with a text field',
        headings > 0 && fields > 0,
        `${headings} heading(s), ${fields} text field(s)`,
      ),
    );
    const focused = await focusField(field);
    check(
      boolCheck(
        "keyboard: the first field of the page takes the focus",
        focused,
        focused ? "focused" : "not focusable",
      ),
    );
    await openKeyboard(page, full);
    await settle(page);
    await judgeAboveKeyboard(ctx, form, field);
    check(focusCheck(await focusOf(page)));
    await shot("keyboard-open");
    await page.setViewportSize(full);
  },
});
