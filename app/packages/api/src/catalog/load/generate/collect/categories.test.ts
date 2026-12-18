// US-BES-12: the member articles of the houseplant and ornamental-plant categories are read with their continuation, in
// article namespace only, and a category with more members than the reader takes stops the run (P-10). Fixture answers.
import { describe, expect, it } from "vitest";
import { routedFeed } from "../source/fake-feed.ts";
import { CATEGORY_PAGES, readCategoryPages } from "./categories.ts";
import { categoryMembers } from "./wikipedia.ts";

const members = (titles: readonly string[], cont?: string) => ({
  ...(cont ? { continue: { continue: "-||", cmcontinue: cont } } : {}),
  query: { categorymembers: titles.map((title) => ({ title })) },
});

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

  it("reads the four houseplant and ornamental-plant categories named by the search (US-BES-12)", async () => {
    const feed = routedFeed(() => members(["Monstera deliciosa"]));
    const pages = await readCategoryPages(feed);
    expect(pages.map((p) => `${p.lang}:${p.title}`)).toEqual(
      CATEGORY_PAGES.map((p) => `${p.lang}:${p.title}`),
    );
    expect(pages.every((p) => p.targets.length === 1)).toBe(true);
    expect(feed.requested).toHaveLength(CATEGORY_PAGES.length);
  });
});
