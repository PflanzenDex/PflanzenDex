import { settle } from "../../../display/one-screen/fit";
import { addressCheck, boolCheck } from "../../check";
import { addressOf, pathReached } from "../../check.page";
import { defineFlow } from "../../flow";

// q-249 (issue 3041): the last place of the keeper keeps the catalog without its search. A search for "Aloe" puts q=Aloe in the
// address, but the stored last place drops it, so a cold start to "/" lands on /discover?view=catalog with an empty search box and
// no request for the old search. The last place is read from the store of the page, the start from a new load of "/".

const SEARCH = "Aloe";
const LAST_PLACE_KEY = "pflanzendex.last-place";
const RESTORED = "/discover?view=catalog";
const SHORT_MS = 10_000;
const LONG_MS = 20_000;

type LastPlace = { address?: unknown };

export default defineFlow({
  name: "cold-start-no-q",
  title:
    "Kaltstart ohne Suche: die letzte Adresse hat kein q=, und die Suchleiste bleibt leer (q-249, issue 3041)",
  screen: "discover-view-catalog",
  run: async (ctx) => {
    const { page, base, check, shot } = ctx;
    await settle(page);

    await page.getByRole("searchbox").first().fill(SEARCH, { timeout: SHORT_MS });
    const typed = await page.waitForURL(/[?&]q=Aloe/, { timeout: LONG_MS }).then(
      () => true,
      () => false,
    );
    check(boolCheck("search: the address takes q=Aloe", typed, await addressOf(page)));

    const stored = await page.evaluate((key) => localStorage.getItem(key), LAST_PLACE_KEY);
    const place = stored ? (JSON.parse(stored) as LastPlace) : null;
    const address = typeof place?.address === "string" ? place.address : "none stored";
    check(
      boolCheck(
        "store: the last place keeps no search (no q=)",
        address !== "none stored" && !address.includes("q="),
        address,
      ),
    );

    const requested: string[] = [];
    const onRequest = (request: { url: () => string }) => {
      if (request.url().includes(`q=${SEARCH}`)) requested.push(request.url());
    };
    page.on("request", onRequest);
    await page.goto(`${base}/`);
    await settle(page);
    page.off("request", onRequest);

    const landed = await pathReached(page, "/discover", LONG_MS);
    check(boolCheck("start: the cold start lands on /discover", landed, await addressOf(page)));
    check(
      addressCheck(
        "start: the address is the catalog without a search",
        RESTORED,
        await addressOf(page),
      ),
    );

    const value = await page
      .getByRole("searchbox")
      .first()
      .inputValue()
      .catch(() => "");
    check(
      boolCheck("search: the search box is empty after the cold start", value === "", `"${value}"`),
    );
    check(
      boolCheck(
        "search: no request for the old search after the cold start",
        requested.length === 0,
        requested[0] ?? "none",
      ),
    );
    await shot("cold-start");
  },
});
