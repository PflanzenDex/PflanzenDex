// US-POK-02: the Wikipedia reads of the generator. A list gives the first link of each item (its target is a candidate
// name); files, categories and table markup are not candidates; an article with a Wikidata item keeps that item.
import { describe, expect, it } from "vitest";
import { FAKE_RETRIEVED_AT, routedFeed } from "../source/fake-feed.ts";
import {
  articleItemIds,
  articleUrl,
  articleWikitext,
  extractListLinks,
  listLinks,
} from "./wikipedia.ts";

describe("US-POK-02 list links", () => {
  it("takes the first link of each list item, in page order and once (US-POK-02)", () => {
    const text = [
      "* [[Monstera deliciosa|Fensterblatt]]",
      "# [[Pilea_peperomioides]]",
      "* [[Monstera deliciosa]] again",
      "| [[Aloe vera]]",
    ].join("\n");
    expect(extractListLinks(text)).toEqual([
      "Monstera deliciosa",
      "Pilea peperomioides",
      "Aloe vera",
    ]);
  });

  it("skips file, category and table markup lines, and text that is no list item (US-POK-02)", () => {
    const text = [
      "[[Datei:Foo.jpg]]",
      "* [[Kategorie:Pflanzen]]",
      "* [[Datei:Bild.jpg|miniatur]]",
      "|-",
      "|}",
      "* ohne Link",
      "Text [[Aloe vera]]",
    ].join("\n");
    expect(extractListLinks(text)).toEqual([]);
  });

  it("reads a list page and cites its page URL and the retrieval time (US-POK-02)", async () => {
    const feed = routedFeed(() => ({ parse: { wikitext: "* [[Efeutute]]" } }));
    expect(await listLinks(feed, "de", "Zimmerpflanze")).toEqual({
      targets: ["Efeutute"],
      url: "https://de.wikipedia.org/wiki/Zimmerpflanze",
      retrievedAt: FAKE_RETRIEVED_AT,
    });
  });

  it("refuses a page answer without wikitext instead of an empty list (US-POK-02, P-10)", async () => {
    const feed = routedFeed(() => ({}));
    await expect(listLinks(feed, "de", "Zimmerpflanze")).rejects.toThrow("has no wikitext");
  });

  it("reads an article's wikitext with its address, and a missing article is null, not an error (US-VAR-01, P-10)", async () => {
    const feed = routedFeed((url) =>
      url.searchParams.get("page") === "Monstera deliciosa"
        ? { parse: { wikitext: "'Albo Variegata' is variegated." } }
        : { error: { code: "missingtitle" } },
    );
    expect(await articleWikitext(feed, "en", "Monstera deliciosa")).toEqual({
      text: "'Albo Variegata' is variegated.",
      url: "https://en.wikipedia.org/wiki/Monstera_deliciosa",
      retrievedAt: FAKE_RETRIEVED_AT,
    });
    expect(await articleWikitext(feed, "en", "Missing article")).toBeNull();
  });
});

describe("US-POK-02 articles and their items", () => {
  it("maps an article to its Wikidata item by the title asked for, and a missing article is absent (US-POK-02)", async () => {
    const feed = routedFeed(() => ({
      query: {
        normalized: [{ from: "efeutute", to: "Efeutute" }],
        pages: [
          { title: "Efeutute", pageprops: { wikibase_item: "Q104" } },
          { title: "Graslilie", missing: true },
        ],
      },
    }));
    const items = await articleItemIds(feed, "de", ["efeutute", "Graslilie"]);
    expect([...items.entries()]).toEqual([["efeutute", "Q104"]]);
  });

  it("cites an article by its page URL with the underscores and the encoded characters (US-POK-02)", () => {
    expect(articleUrl("de", "Zimmerpflanze")).toBe("https://de.wikipedia.org/wiki/Zimmerpflanze");
    expect(articleUrl("en", "Monstera deliciosa")).toBe(
      "https://en.wikipedia.org/wiki/Monstera_deliciosa",
    );
    expect(articleUrl("de", "Grünlilie")).toBe("https://de.wikipedia.org/wiki/Gr%C3%BCnlilie");
  });
});
