import { defineFlow } from "../../flow";
import { layerNoteUnder } from "./offline";

// FX-27 (issue 3008): offline with the layer "Urlaub eintragen" open (opened online by the screen): the short note stands under
// the layer title and covers neither the title nor the content that follows it.
export default defineFlow({
  name: "offline-layer",
  title:
    'Offline in der Ebene "Urlaub eintragen": der Hinweis steht unter dem Titel, ohne Überlappung (FX-27)',
  screen: "account-achievements-pause",
  run: async (ctx) => {
    const { page } = ctx;
    await page.context().setOffline(true);
    try {
      await layerNoteUnder(ctx, "Urlaub eintragen");
      await ctx.shot("offline-layer");
    } finally {
      await page.context().setOffline(false);
    }
  },
});
