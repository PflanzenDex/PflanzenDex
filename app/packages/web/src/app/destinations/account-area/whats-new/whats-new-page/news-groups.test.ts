import { describe, expect, it } from "vitest";
import { AREAS, newsEntries, type Area, type Kind, type LineObject } from "../news-lines.mjs";
import { groupNews } from "./news-groups";

const make = (line: string, area: Area, kind: Kind): LineObject => ({ line, area, kind });
const entriesOf = (
  unreleased: LineObject[],
  versions: { version: string; lines: LineObject[] }[],
) => newsEntries({ unreleased, versions: versions.map((v) => ({ ...v, date: "2026-11-06" })) }, []);

describe("US-QS-27 the page groups the lines by version and area", () => {
  it("US-QS-27 puts the unreleased lines first, then each version, each under its heading", () => {
    const groups = groupNews(
      entriesOf(
        [make("Offen", "Heute", "feature")],
        [
          { version: "1.2.0", lines: [make("Neuer", "Heute", "feature")] },
          { version: "1.1.0", lines: [make("Älter", "Heute", "feature")] },
        ],
      ),
    );
    expect(groups.map((group) => group.heading.version)).toEqual([null, "1.2.0", "1.1.0"]);
    expect(
      groups.map((group) => group.areas.flatMap((a) => a.features.map((l) => l.line))),
    ).toEqual([["Offen"], ["Neuer"], ["Älter"]]);
  });

  it("US-QS-27 orders the areas Heute, Sammlung, Entdecken, Freunde, Konto, Überall whatever order the lines come in", () => {
    const lines = [...AREAS].reverse().map((area) => make(`Zeile ${area}`, area, "feature"));
    const [group] = groupNews(entriesOf(lines, []));
    expect(group?.areas.map((a) => a.area)).toEqual([
      "Heute",
      "Sammlung",
      "Entdecken",
      "Freunde",
      "Konto",
      "Überall",
    ]);
  });

  it("US-QS-27 leaves out an area without lines in that group", () => {
    const [group] = groupNews(
      entriesOf([make("A", "Konto", "feature"), make("B", "Heute", "fix")], []),
    );
    expect(group?.areas.map((a) => a.area)).toEqual(["Heute", "Konto"]);
  });

  it("US-QS-27 splits an area into its features and its fixes and keeps the order of the lines (newest first)", () => {
    const [group] = groupNews(
      entriesOf(
        [
          make("F1", "Sammlung", "feature"),
          make("X1", "Sammlung", "fix"),
          make("F2", "Sammlung", "feature"),
          make("X2", "Sammlung", "fix"),
        ],
        [],
      ),
    );
    const sammlung = group?.areas[0];
    expect(sammlung?.features.map((l) => l.line)).toEqual(["F1", "F2"]);
    expect(sammlung?.fixes.map((l) => l.line)).toEqual(["X1", "X2"]);
  });

  it("US-QS-27 an area that holds only fixes has no features and still names its fixes", () => {
    const [group] = groupNews(entriesOf([make("Nur ein Fix", "Freunde", "fix")], []));
    expect(group?.areas).toHaveLength(1);
    expect(group?.areas[0]?.features).toEqual([]);
    expect(group?.areas[0]?.fixes.map((l) => l.line)).toEqual(["Nur ein Fix"]);
  });

  it("US-QS-27 the same area in two versions stays in its own version", () => {
    const groups = groupNews(
      entriesOf(
        [make("Offen", "Konto", "feature")],
        [{ version: "1.0.0", lines: [make("Alt", "Konto", "feature")] }],
      ),
    );
    expect(groups).toHaveLength(2);
    expect(groups[0]?.areas[0]?.features.map((l) => l.line)).toEqual(["Offen"]);
    expect(groups[1]?.areas[0]?.features.map((l) => l.line)).toEqual(["Alt"]);
  });

  it("US-QS-27 no line is lost: every line is a feature or a fix of exactly one area (P-10)", () => {
    const lines = AREAS.flatMap((area) => [
      make(`${area} neu`, area, "feature"),
      make(`${area} klein`, area, "fix"),
    ]);
    const groups = groupNews(
      entriesOf(lines.slice(0, 7), [{ version: "1.0.0", lines: lines.slice(7) }]),
    );
    const shown = groups.flatMap((g) => g.areas.flatMap((a) => [...a.features, ...a.fixes]));
    expect(shown.map((l) => l.line).sort()).toEqual(lines.map((l) => l.line).sort());
  });

  it("US-QS-27 no lines give no groups", () => {
    expect(groupNews([])).toEqual([]);
  });
});
