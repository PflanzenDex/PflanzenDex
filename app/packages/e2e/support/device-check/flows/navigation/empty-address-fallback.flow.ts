import { addressCheck } from "../../check";
import { addressOf, shownCheck } from "../../check.page";
import { defineFlow } from "../../flow";

// SG-NAV-09 (issue 2937): an address that names nothing keeps its address and shows an empty state that says why and what to do
// next. It never falls back silently to another page. Two cases: an unknown sheet of the list (the notice after its hold), and a
// plant address whose id is well formed but names no plant (the page "Diese Pflanze gibt es nicht in deiner Sammlung" with
// "Zur Sammlung"). A malformed id is not used: the preview server answers it with a 404 before the app runs.

const UNKNOWN = "/collection?view=plants&sheet=unbekannt";
const MISSING = "/collection/plant/00000000-0000-4000-8000-000000000000";
const SHOW_MS = 10_000;

export default defineFlow({
  name: "empty-address-fallback",
  title: "An address that names nothing keeps its address and says why (SG-NAV-09, issue 2937)",
  screen: "collection-view-plants",
  async run(ctx) {
    const { page, base } = ctx;

    // An unknown sheet: the notice says the view is not there and why, the address stays, "Schließen" is the next step.
    await page.goto(`${base}${UNKNOWN}`);
    ctx.check(
      await shownCheck(
        "unknown sheet: the notice says the view is not there",
        page.getByText("Diese Ansicht gibt es nicht", { exact: true }),
        SHOW_MS,
      ),
    );
    ctx.check(
      await shownCheck(
        "unknown sheet: the notice says why",
        page.getByText("Der Link passt zu keiner Ansicht dieser Seite.", { exact: false }),
        SHOW_MS,
      ),
    );
    ctx.check(
      await shownCheck(
        "unknown sheet: the next step (Schließen) is shown",
        page.getByRole("button", { name: "Schließen", exact: true }),
        SHOW_MS,
      ),
    );
    ctx.check(addressCheck("unknown sheet: the address is kept", UNKNOWN, await addressOf(page)));
    await ctx.shot("unknown-sheet");

    // A plant address that names no plant: the page says so and leads back; the address stays.
    await page.goto(`${base}${MISSING}`);
    ctx.check(
      await shownCheck(
        "missing plant: the page says the plant is not there",
        page.getByText("Diese Pflanze gibt es nicht in deiner Sammlung", { exact: true }),
        SHOW_MS,
      ),
    );
    ctx.check(
      await shownCheck(
        "missing plant: the next step (Zur Sammlung) is shown",
        page.getByRole("button", { name: "Zur Sammlung", exact: true }),
        SHOW_MS,
      ),
    );
    ctx.check(addressCheck("missing plant: the address is kept", MISSING, await addressOf(page)));
    await ctx.shot("missing-plant");
  },
});
