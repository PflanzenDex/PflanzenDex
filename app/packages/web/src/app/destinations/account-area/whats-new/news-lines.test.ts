import { describe, expect, it } from "vitest";
import {
  AREAS,
  KINDS,
  fragmentEntry,
  fragmentLine,
  germanDate,
  isFragmentName,
  lineObject,
  newsEntries,
  orderFragments,
  planRelease,
  type Area,
  type Fragment,
  type Kind,
  type LineObject,
  type NewsFile,
  type NewsVersion,
} from "./news-lines.mjs";

const obj = (
  line: string,
  area: Area = "Heute",
  kind: Kind = "feature",
  highlight?: true,
): LineObject => (highlight ? { line, area, kind, highlight } : { line, area, kind });
const news = (unreleased: LineObject[] = [], versions: NewsVersion[] = []): NewsFile => ({
  unreleased,
  versions,
});
const frag = (name: string, line = `Zeile ${name}`, area: Area = "Heute", kind: Kind = "feature") =>
  ({ name, ...obj(line, area, kind) }) as Fragment;
/** A fragment that is not usable: the file is not valid JSON or lacks a field. */
const broken = (name: string, extra: object = {}) => ({ name, ...extra }) as unknown as Fragment;

describe("US-DEV-06 fragment names and lines", () => {
  it("US-DEV-06 a fragment name is the issue number, a dash, a slug and .json", () => {
    expect(isFragmentName("1486-news-entries.json")).toBe(true);
    expect(isFragmentName("news.de.json")).toBe(false);
    expect(isFragmentName("1486-News.json")).toBe(false);
    expect(isFragmentName("1486.json")).toBe(false);
  });

  it("US-DEV-06 the line of a fragment is its non-empty text, trimmed", () => {
    expect(fragmentLine('{ "line": "  Eine Zeile. " }')).toBe("Eine Zeile.");
    expect(fragmentLine('{ "line": "" }')).toBeNull();
    expect(fragmentLine('{ "line": 3 }')).toBeNull();
    expect(fragmentLine('{ "text": "falscher Schlüssel" }')).toBeNull();
    expect(fragmentLine("kein JSON")).toBeNull();
    expect(fragmentLine("null")).toBeNull();
  });

  it("US-DEV-06 the dates of the versions are shown as German dates", () => {
    expect(germanDate("2026-11-06")).toBe("06.11.2026");
    expect(germanDate("unbekannt")).toBe("unbekannt");
  });
});

describe("US-DEV-06 the areas and kinds of a line", () => {
  it("US-DEV-06 the areas are Heute, Sammlung, Entdecken, Freunde, Konto and Überall, in this order", () => {
    expect(AREAS).toEqual(["Heute", "Sammlung", "Entdecken", "Freunde", "Konto", "Überall"]);
  });

  it("US-DEV-06 a line is a feature or a fix", () => {
    expect(KINDS).toEqual(["feature", "fix"]);
  });
});

describe("US-DEV-06 the fragment format", () => {
  const entry = (content: object) => fragmentEntry(JSON.stringify(content));

  it("US-DEV-06 a fragment holds line, area and kind, and highlight when it is a proposal", () => {
    expect(entry({ line: " Eine Zeile. ", area: "Sammlung", kind: "fix" })).toEqual({
      line: "Eine Zeile.",
      area: "Sammlung",
      kind: "fix",
      highlight: false,
    });
    expect(entry({ line: "Neu.", area: "Überall", kind: "feature", highlight: true })).toEqual({
      line: "Neu.",
      area: "Überall",
      kind: "feature",
      highlight: true,
    });
  });

  it("US-DEV-06 QG-U3 a fragment without a valid area is refused", () => {
    expect(entry({ line: "Zeile.", kind: "feature" })).toBeNull();
    expect(entry({ line: "Zeile.", area: "heute", kind: "feature" })).toBeNull();
    expect(entry({ line: "Zeile.", area: "Pflanzen", kind: "feature" })).toBeNull();
    expect(entry({ line: "Zeile.", area: 3, kind: "feature" })).toBeNull();
  });

  it("US-DEV-06 QG-U3 a fragment without a valid kind is refused", () => {
    expect(entry({ line: "Zeile.", area: "Heute" })).toBeNull();
    expect(entry({ line: "Zeile.", area: "Heute", kind: "bug" })).toBeNull();
    expect(entry({ line: "Zeile.", area: "Heute", kind: "Feature" })).toBeNull();
  });

  it("US-DEV-06 QG-U3 a fragment without a line is refused", () => {
    expect(entry({ area: "Heute", kind: "feature" })).toBeNull();
    expect(entry({ line: "   ", area: "Heute", kind: "feature" })).toBeNull();
    expect(entry({ line: 3, area: "Heute", kind: "feature" })).toBeNull();
    expect(fragmentEntry("kein JSON")).toBeNull();
    expect(fragmentEntry("null")).toBeNull();
    expect(fragmentEntry("[]")).toBeNull();
  });

  it("US-DEV-06 QG-U3 highlight is only true and only with a feature", () => {
    const base = { line: "Zeile.", area: "Heute" };
    expect(entry({ ...base, kind: "fix", highlight: true })).toBeNull();
    expect(entry({ ...base, kind: "feature", highlight: false })).toBeNull();
    expect(entry({ ...base, kind: "fix", highlight: false })).toBeNull();
    expect(entry({ ...base, kind: "feature", highlight: "true" })).toBeNull();
    expect(entry({ ...base, kind: "feature", highlight: 1 })).toBeNull();
    expect(entry({ ...base, kind: "feature", highlight: null })).toBeNull();
  });

  it("US-DEV-06 a value that is no fragment object is no line object", () => {
    expect(lineObject("Eine Zeile.")).toBeNull();
    expect(lineObject(undefined)).toBeNull();
    expect(lineObject(["Heute"])).toBeNull();
  });
});

describe("US-DEV-06 the display order of the fragments", () => {
  it("US-DEV-06 the newest issue comes first, a tie is ordered by file name", () => {
    const order = orderFragments([
      frag("1400-a.json"),
      frag("1486-b.json"),
      frag("1486-a.json"),
      frag("1401-c.json"),
    ]).map((f) => f.name);
    expect(order).toEqual(["1486-a.json", "1486-b.json", "1401-c.json", "1400-a.json"]);
  });

  it("US-DEV-06 the order does not depend on the order the files are read in", () => {
    const a = [frag("1401-x.json"), frag("1402-y.json")];
    expect(orderFragments(a)).toEqual(orderFragments([...a].reverse()));
  });
});

describe("US-DEV-06 the lines in display order", () => {
  it("US-DEV-06 fragments first, then the unreleased lines, then the versions, each with its heading", () => {
    const entries = newsEntries(
      news(
        [obj("Alt A"), obj("Alt B")],
        [
          { version: "1.2.0", date: "2026-11-06", lines: [obj("V1 a"), obj("V1 b")] },
          { version: "1.1.0", date: "2026-10-01", lines: [obj("V0 a")] },
        ],
      ),
      [frag("1490-neu.json", "Neu"), frag("1480-aelter.json", "Älter")],
    );
    expect(entries.map((e) => e.line)).toEqual([
      "Neu",
      "Älter",
      "Alt A",
      "Alt B",
      "V1 a",
      "V1 b",
      "V0 a",
    ]);
    expect(entries.map((e) => e.heading)).toEqual([
      { version: null, date: null },
      null,
      null,
      null,
      { version: "1.2.0", date: "2026-11-06" },
      null,
      { version: "1.1.0", date: "2026-10-01" },
    ]);
  });

  it("US-DEV-06 a line keeps its area, kind and highlight in the list", () => {
    const entries = newsEntries(
      news(
        [obj("Alt", "Freunde", "fix")],
        [
          {
            version: "1.0.0",
            date: "2026-10-01",
            lines: [obj("Hervorgehoben", "Konto", "feature", true)],
          },
        ],
      ),
      [frag("1490-neu.json", "Neu", "Sammlung", "feature")],
    );
    expect(
      entries.map(({ line, area, kind, highlight }) => ({ line, area, kind, highlight })),
    ).toEqual([
      { line: "Neu", area: "Sammlung", kind: "feature", highlight: false },
      { line: "Alt", area: "Freunde", kind: "fix", highlight: false },
      { line: "Hervorgehoben", area: "Konto", kind: "feature", highlight: true },
    ]);
  });

  it("US-DEV-06 a fragment without a usable line is left out of the list, not shown empty", () => {
    const entries = newsEntries(news([obj("Alt")]), [
      broken("1490-leer.json", { line: "", area: "Heute", kind: "feature" }),
      broken("1492-ohne-bereich.json", { line: "Ohne Bereich", kind: "feature" }),
      frag("1491-ok.json", "Ok"),
    ]);
    expect(entries.map((e) => e.line)).toEqual(["Ok", "Alt"]);
  });
});

describe("US-DEV-06 a release moves the lines and shows each line once", () => {
  const before = news(
    [obj("Alt A", "Sammlung", "fix"), obj("Alt B", "Konto", "feature", true)],
    [{ version: "1.0.0", date: "2026-10-01", lines: [obj("V0")] }],
  );
  const fragments = [
    frag("1490-neu.json", "Neu", "Freunde"),
    { name: "1480-aelter.json", ...obj("Älter", "Entdecken", "feature", true) } as Fragment,
  ];

  it("US-DEV-06 the release lists the same lines in the same order before and after", () => {
    const { news: after } = planRelease({
      news: before,
      fragments,
      version: "1.1.0",
      date: "2026-11-06",
    });
    const shownBefore = newsEntries(before, fragments);
    const shownAfter = newsEntries(after, []);
    expect(shownAfter.map((e) => e.line)).toEqual(shownBefore.map((e) => e.line));
    expect(shownAfter.map((e) => [e.area, e.kind, e.highlight])).toEqual(
      shownBefore.map((e) => [e.area, e.kind, e.highlight]),
    );
  });

  it("US-DEV-06 the new version takes the fragments and the unreleased lines and goes first, fields unchanged", () => {
    const plan = planRelease({ news: before, fragments, version: "1.1.0", date: "2026-11-06" });
    expect(plan.news.unreleased).toEqual([]);
    expect(plan.news.versions.map((v) => v.version)).toEqual(["1.1.0", "1.0.0"]);
    expect(plan.news.versions[0]).toEqual({
      version: "1.1.0",
      date: "2026-11-06",
      lines: [
        { line: "Neu", area: "Freunde", kind: "feature" },
        { line: "Älter", area: "Entdecken", kind: "feature", highlight: true },
        { line: "Alt A", area: "Sammlung", kind: "fix" },
        { line: "Alt B", area: "Konto", kind: "feature", highlight: true },
      ],
    });
    expect(plan.remove).toEqual(["1490-neu.json", "1480-aelter.json"]);
  });

  it("US-DEV-06 a line that is no highlight has no highlight field in the file", () => {
    const plan = planRelease({ news: before, fragments, version: "1.1.0", date: "2026-11-06" });
    const lines = plan.news.versions[0]?.lines ?? [];
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines)
      expect(Object.keys(line)).toEqual(
        line.highlight ? ["line", "area", "kind", "highlight"] : ["line", "area", "kind"],
      );
  });

  it("US-DEV-06 the release lists the proposed highlights of the version", () => {
    const plan = planRelease({ news: before, fragments, version: "1.1.0", date: "2026-11-06" });
    expect(plan.highlights.map((h) => h.line)).toEqual(["Älter", "Alt B"]);
    const none = planRelease({
      news: news([obj("Eine")]),
      fragments: [],
      version: "1.1.0",
      date: "2026-11-06",
    });
    expect(none.highlights).toEqual([]);
  });

  it("US-DEV-06 a line that moved into a version has the same count, so it is not new", () => {
    const total = newsEntries(before, fragments).length;
    const plan = planRelease({ news: before, fragments, version: "1.1.0", date: "2026-11-06" });
    expect(newsEntries(plan.news, []).length).toBe(total);
  });

  it("US-DEV-06 a version that exists already is refused", () => {
    expect(() =>
      planRelease({ news: before, fragments, version: "1.0.0", date: "2026-11-06" }),
    ).toThrow(/exists already/);
  });

  it("US-DEV-06 a version that is not x.y.z is refused", () => {
    for (const version of ["v1.1.0", "1.1", "1.1.0-rc1", ""])
      expect(() => planRelease({ news: before, fragments, version, date: "2026-11-06" })).toThrow(
        /x\.y\.z/,
      );
  });

  it("US-DEV-06 a date that is not YYYY-MM-DD is refused", () => {
    expect(() =>
      planRelease({ news: before, fragments, version: "1.1.0", date: "06.11.2026" }),
    ).toThrow(/YYYY-MM-DD/);
  });

  it("US-DEV-06 a fragment without a line blocks the release, so no line vanishes", () => {
    expect(() =>
      planRelease({
        news: before,
        fragments: [...fragments, broken("1499-kaputt.json", { line: null })],
        version: "1.1.0",
        date: "2026-11-06",
      }),
    ).toThrow(/1499-kaputt\.json/);
  });

  it("US-DEV-06 a fragment without a valid area or kind blocks the release, nothing is written", () => {
    for (const extra of [
      { line: "Zeile", kind: "feature" },
      { line: "Zeile", area: "Heute" },
      { line: "Zeile", area: "Garten", kind: "feature" },
      { line: "Zeile", area: "Heute", kind: "fix", highlight: true },
    ])
      expect(() =>
        planRelease({
          news: before,
          fragments: [...fragments, broken("1499-kaputt.json", extra)],
          version: "1.1.0",
          date: "2026-11-06",
        }),
      ).toThrow(/1499-kaputt\.json.*nothing was changed/);
  });

  it("US-DEV-06 an unreleased line of news.de.json without area or kind blocks the release", () => {
    const old = news([{ line: "Alt" } as unknown as LineObject]);
    expect(() =>
      planRelease({ news: old, fragments, version: "1.1.0", date: "2026-11-06" }),
    ).toThrow(/unreleased line 1/);
  });

  it("US-DEV-06 a release without any unreleased line is refused", () => {
    expect(() =>
      planRelease({ news: news([], []), fragments: [], version: "1.1.0", date: "2026-11-06" }),
    ).toThrow(/no unreleased line/);
  });
});

describe("US-DEV-06 · US-QS-32 the optional title of a line (issue 2015)", () => {
  const entry = (content: object) => fragmentEntry(JSON.stringify(content));
  const withTitle = (title: unknown) => ({
    title,
    line: "Eine Zeile.",
    area: "Heute",
    kind: "feature",
  });

  it("US-DEV-06 a line may hold a title, the short name of the change, and it is trimmed", () => {
    expect(entry(withTitle(" Offline-Hinweis "))).toEqual({
      title: "Offline-Hinweis",
      line: "Eine Zeile.",
      area: "Heute",
      kind: "feature",
      highlight: false,
    });
  });

  it("US-DEV-06 a line without a title has no title field, not an empty one", () => {
    const parsed = entry({ line: "Eine Zeile.", area: "Heute", kind: "feature" });
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed ?? {})).not.toContain("title");
  });

  it("US-DEV-06 QG-U3 a title that is empty or no text is refused, so a file has one way to say 'no title'", () => {
    for (const title of ["", "   ", 3, null, true, ["Titel"]])
      expect(entry(withTitle(title))).toBeNull();
  });

  it("US-DEV-06 the list keeps the title of a fragment, an unreleased line and a released line", () => {
    const titled = (line: string, title: string): LineObject => ({ title, ...obj(line) });
    const entries = newsEntries(
      news(
        [titled("Alt", "Titel Alt")],
        [{ version: "1.0.0", date: "2026-10-01", lines: [titled("V0", "Titel V0")] }],
      ),
      [{ name: "1490-neu.json", ...titled("Neu", "Titel Neu") } as Fragment],
    );
    expect(entries.map((e) => [e.title, e.line])).toEqual([
      ["Titel Neu", "Neu"],
      ["Titel Alt", "Alt"],
      ["Titel V0", "V0"],
    ]);
  });

  it("US-DEV-06 a release keeps the title of every line, as the first field of the line in the file", () => {
    const before = news([{ title: "Titel Alt", ...obj("Alt", "Konto", "feature", true) }]);
    const fragments = [
      { name: "1490-neu.json", title: "Titel Neu", ...obj("Neu") } as Fragment,
      { name: "1480-ohne.json", ...obj("Ohne Titel") } as Fragment,
    ];
    const plan = planRelease({ news: before, fragments, version: "1.1.0", date: "2026-11-06" });
    expect(plan.news.versions[0]?.lines).toEqual([
      { title: "Titel Neu", line: "Neu", area: "Heute", kind: "feature" },
      { line: "Ohne Titel", area: "Heute", kind: "feature" },
      { title: "Titel Alt", line: "Alt", area: "Konto", kind: "feature", highlight: true },
    ]);
    expect((plan.news.versions[0]?.lines ?? []).map((line) => Object.keys(line))).toEqual([
      ["title", "line", "area", "kind"],
      ["line", "area", "kind"],
      ["title", "line", "area", "kind", "highlight"],
    ]);
    expect(newsEntries(plan.news, []).map((e) => e.title)).toEqual([
      "Titel Neu",
      undefined,
      "Titel Alt",
    ]);
  });

  it("US-DEV-06 a fragment with an empty title blocks the release, so no line vanishes", () => {
    expect(() =>
      planRelease({
        news: news([obj("Alt")]),
        fragments: [broken("1499-kaputt.json", withTitle(""))],
        version: "1.1.0",
        date: "2026-11-06",
      }),
    ).toThrow(/1499-kaputt\.json.*nothing was changed/);
  });
});
