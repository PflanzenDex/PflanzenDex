import { defineFlow } from "../../flow";
import { topNoteAbove } from "./offline";

// FX-27 (issue 3008): offline on "Heute", then on the full page "Sammlung": the note stands at the top of the content, above the
// page heading. The tab is clicked inside the app (the browser is offline, so no page is loaded).
export default defineFlow({
  name: "offline-pages",
  title:
    "Offline auf Heute und Sammlung: der Hinweis steht oben im Inhalt, über der Überschrift (FX-27)",
  screen: "today",
  run: async (ctx) => {
    const { page } = ctx;
    await page.context().setOffline(true);
    try {
      await topNoteAbove(ctx, "Heute", "today");
      await ctx.shot("offline-today");
      await page
        .getByRole("navigation", { name: "Navigation unten" })
        .getByRole("link", { name: "Sammlung", exact: true })
        .click();
      await page.getByRole("heading", { level: 1, name: "Sammlung", exact: true }).waitFor();
      await topNoteAbove(ctx, "Sammlung", "collection");
      await ctx.shot("offline-collection");
    } finally {
      await page.context().setOffline(false);
    }
  },
});
