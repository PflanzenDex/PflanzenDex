import { describe, expect, it } from "vitest";
import { commonsInfo, commonsRequest, commonsTitle } from "./commons";

const answer = (info: Record<string, unknown>) => ({
  query: { pages: { "7": { imageinfo: [info] } } },
});
const meta = (values: Record<string, string>) =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { value: v }]));
const file = {
  url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Ficus_benjamina.jpg",
  descriptionurl: "https://commons.wikimedia.org/wiki/File:Ficus_benjamina.jpg",
};

describe("US-POK-03 US-WUN-04 a Commons file is addressed and read without trusting the answer", () => {
  it("names the file of a file page or an upload address, and nothing else", () => {
    expect(commonsTitle(file.descriptionurl)).toBe("File:Ficus benjamina.jpg");
    expect(commonsTitle(file.url)).toBe("File:Ficus benjamina.jpg");
    expect(commonsTitle("https://upload.wikimedia.org/wikipedia/de/a/ab/Ficus.jpg")).toBeNull();
    expect(
      commonsTitle("https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/F.jpg/9px-F.jpg"),
    ).toBeNull();
    expect(commonsTitle("https://commons.wikimedia.org/wiki/File:%E0%A4%A.jpg")).toBeNull();
  });

  it("US-POK-03 US-WUN-04 takes the address with the query Wikimedia appends, and drops the query", () => {
    const query = "?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original";
    expect(commonsTitle(file.url + query)).toBe("File:Ficus benjamina.jpg");
    expect(commonsInfo(answer({ ...file, url: file.url + query }))?.downloadUrl).toBe(file.url);
    for (const refused of [
      `https://upload.wikimedia.org/wikipedia/de/a/ab/Ficus.jpg${query}`,
      `https://evil.test/wikipedia/commons/a/ab/Ficus.jpg${query}`,
      `https://evil.test/?${file.url}`,
      `${file.url}?a=1#b`,
      `${file.url}?a=1 b`,
    ])
      expect(commonsTitle(refused), refused).toBeNull();
  });

  it("asks the Commons API for url, mime and metadata of one title", () => {
    expect(commonsRequest("File:A b.jpg")).toMatchObject({
      source: "commons",
      query: { titles: "File:A b.jpg", prop: "imageinfo", iiprop: "url|mime|extmetadata" },
    });
  });

  it("reads download address, file page, license, author (plain text) and the non-free mark", () => {
    const read = commonsInfo(
      answer({
        ...file,
        extmetadata: meta({
          LicenseShortName: " CC BY-SA 4.0 ",
          Artist: '<a href="//x">Anna <b>Beispiel</b></a>',
          NonFree: "True",
        }),
      }),
    );
    expect(read).toEqual({
      downloadUrl: file.url,
      filePageUrl: file.descriptionurl,
      license: "CC BY-SA 4.0",
      author: "Anna Beispiel",
      nonFree: true,
    });
  });

  it("an answer without metadata gives empty license and author, never a guess (P-08)", () => {
    expect(commonsInfo(answer(file))).toEqual({
      downloadUrl: file.url,
      filePageUrl: file.descriptionurl,
      license: "",
      author: "",
      nonFree: false,
    });
  });

  it("an unreadable answer, a missing file or a download address on another host is no file", () => {
    expect(commonsInfo(null)).toBeNull();
    expect(commonsInfo("nonsense")).toBeNull();
    expect(commonsInfo({ query: { pages: { "-1": { missing: "" } } } })).toBeNull();
    expect(commonsInfo(answer({ ...file, url: "https://evil.test/x.jpg" }))).toBeNull();
    expect(commonsInfo(answer({ url: file.url }))).toBeNull();
  });

  it("US-POK-03 an address that is no text is no file, never an exception", () => {
    for (const url of [7, {}, ["x"], null, true])
      expect(commonsInfo(answer({ ...file, url })), JSON.stringify(url)).toBeNull();
    for (const descriptionurl of [7, {}, ["x"], null, ""])
      expect(commonsInfo(answer({ ...file, descriptionurl }))).toBeNull();
  });
});
