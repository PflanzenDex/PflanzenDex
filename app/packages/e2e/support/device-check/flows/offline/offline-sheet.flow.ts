import { defineFlow } from "../../flow";
import { layerReasonUnder, topNoteAbove } from "./offline";

// FX-27 (issue 3008): offline with the sheet "Einstellungen: Licht" open (opened online by the screen): the reason that its
// form cannot save now stands under the sheet title, not over it (SG-BTN-05). Closed with Escape, the settings page shows the
// full note at the top of its content.
export default defineFlow({
  name: "offline-sheet",
  title:
    'Offline im Sheet "Einstellungen: Licht": der Grund steht unter dem Titel, der Hinweis danach oben in den Einstellungen (FX-27)',
  screen: "account-settings-sheet-light",
  run: async (ctx) => {
    const { page } = ctx;
    await page.context().setOffline(true);
    try {
      await layerReasonUnder(ctx, "Licht");
      await ctx.shot("offline-sheet");
      await page.keyboard.press("Escape");
      await page.getByRole("heading", { level: 1, name: "Einstellungen", exact: true }).waitFor();
      await topNoteAbove(ctx, "Einstellungen", "settings", true);
      await ctx.shot("offline-settings");
    } finally {
      await page.context().setOffline(false);
    }
  },
});
