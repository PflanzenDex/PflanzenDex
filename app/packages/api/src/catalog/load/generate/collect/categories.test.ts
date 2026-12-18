// US-BES-12: the member articles of the houseplant and ornamental-plant categories are read with their continuation, in
// article namespace only, and a category with more members than the reader takes stops the run (P-10). A houseplant group
// also gives the articles of its direct subcategories, one level only. Fixture answers.
import { describe, expect, it } from "vitest";
import { routedFeed } from "../source/fake-feed.ts";
import { CATEGORY_PAGES, readCategoryPages } from "./categories.ts";
import { categoryMembers } from "./wikipedia.ts";

const members = (titles: readonly string[], cont?: string) => ({
  ...(cont ? { continue: { continue: "-||", cmcontinue: cont } } : {}),
  query: { categorymembers: titles.map((title) => ({ title })) },
});

/** The category a request asks for, decoded, and whether it asks for subcategories. */
const askedOf = (requested: string) => {
  const url = new URL(requested);
  return {
    title: url.searchParams.get("cmtitle"),
    subcat: url.searchParams.get("cmtype") === "subcat",
  };
};

describe("US-BES-12 category members", () => {
  it("reads every answer of a category through its continuation, once per title (US-BES-12)", async () => {
    const feed = routedFeed((url) => {
      if (url.searchParams.get("cmcontinue") === "page|2") return members(["Aloe vera"]);
      return members(["Monstera deliciosa", "Monstera deliciosa"], "page|2");
    });
    const read = await categoryMembers(feed, "en", "Category:House plants");
    expect(read.targets).toEqual(["Monstera deliciosa", "Aloe vera"]);
    expect(read.url).toBe("https://en.wikipedia.org/wiki/Category%3AHouse_plants");
    expect(feed.requested).toHaveLength(2);
    expect(feed.requested[0]).toContain("cmnamespace=0");
    expect(feed.requested[0]).toContain("cmtype=page");
  });

  it("stops with an error when a category has more members than the reader takes (P-10, US-BES-12)", async () => {
    const feed = routedFeed(() => members(["Aloe vera"], "page|more"));
    await expect(categoryMembers(feed, "de", "Kategorie:Zierpflanze")).rejects.toThrow(
      /more members than the reader takes/u,
    );
  });

  it("reads the direct subcategories of a category in the category namespace (US-BES-12)", async () => {
    const feed = routedFeed(() => members(["Category:Mammillaria", "Category:Aloe"]));
    const read = await categoryMembers(feed, "en", "Category:Cacti", "subcat");
    expect(read.targets).toEqual(["Category:Mammillaria", "Category:Aloe"]);
    expect(feed.requested[0]).toContain("cmnamespace=14");
    expect(feed.requested[0]).toContain("cmtype=subcat");
  });

  it("reads a houseplant group with the articles of its direct subcategories, one level only (US-BES-12)", async () => {
    const feed = routedFeed((url) => {
      const title = url.searchParams.get("cmtitle");
      if (url.searchParams.get("cmtype") === "subcat") {
        return title === "Category:Cacti"
          ? members(["Category:Mammillaria", "Category:Aloe"])
          : members(["Category:Deeper"]);
      }
      if (title === "Category:Cacti") return members(["Echinocactus grusonii"]);
      if (title === "Category:Mammillaria") return members(["Mammillaria bocasana"]);
      return members(["Aloe vera"]);
    });
    const [page] = await readCategoryPages(feed, [
      { lang: "en", title: "Category:Cacti", role: "houseplant", subcategories: true },
    ]);
    expect(page?.targets).toEqual(["Echinocactus grusonii", "Mammillaria bocasana", "Aloe vera"]);
    expect(page?.kind).toBe("category");
    // The group, its subcategories and the two article lists of the subcategories; no subcategory of a subcategory.
    expect(feed.requested).toHaveLength(4);
    const subcatAsks = feed.requested
      .map(askedOf)
      .filter((a) => a.subcat)
      .map((a) => a.title);
    expect(subcatAsks).toEqual(["Category:Cacti"]);
  });

  it("reads the category pages named by the search, the houseplant groups with their subcategories (US-BES-12)", async () => {
    const feed = routedFeed((url) =>
      url.searchParams.get("cmtype") === "subcat" ? members([]) : members(["Monstera deliciosa"]),
    );
    const pages = await readCategoryPages(feed);
    expect(pages.map((p) => `${p.lang}:${p.title}`)).toEqual(
      CATEGORY_PAGES.map((p) => `${p.lang}:${p.title}`),
    );
    expect(pages.every((p) => p.targets.length === 1)).toBe(true);
    // One request per category, one per subcategory list of each group (17 groups, en and de).
    const groups = CATEGORY_PAGES.filter((p) => p.subcategories).length;
    expect(groups).toBe(17);
    expect(feed.requested).toHaveLength(CATEGORY_PAGES.length + groups);
  });
});
