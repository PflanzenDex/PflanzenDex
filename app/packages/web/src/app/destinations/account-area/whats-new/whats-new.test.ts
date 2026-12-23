// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import newsFile from "@/news/news.de.json";
import { AREAS, KINDS, lineObject, newsEntries, planRelease } from "./news-lines.mjs";
import { capSeen, lineKey, SEEN_CAP } from "./news-keys";
import {
  NEWS_ENTRIES,
  bannerBatch,
  endBanner,
  markAllNewsSeen,
  markKeysSeen,
  unseenEntries,
} from "./whats-new";
import type { NewsEntry, NewsFile } from "./news-lines.mjs";

/** The news file in the shape its lines have (an empty list of unreleased lines types as `never[]` otherwise). */
const news = newsFile as NewsFile;
const SEEN = "pflanzendex.news-seen-lines";
const LEGACY = "pflanzendex.news-seen";
const ALL_KEYS = NEWS_ENTRIES.map((entry) => lineKey(entry.line));

/** The line at a position of the list; a position outside the list is a broken test. */
function at(index: number): NewsEntry {
  const entry = NEWS_ENTRIES[index];
  if (entry === undefined) throw new Error(`no line at ${index}`);
  return entry;
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

/** Stores the seen set so that exactly the lines at `unseen` (positions in the list) are unseen. */
function unseenAt(unseen: readonly number[]) {
  window.localStorage.setItem(
    SEEN,
    JSON.stringify(ALL_KEYS.filter((_key, index) => !unseen.includes(index))),
  );
}

const textsOf = (entries: readonly { line: string }[]) => entries.map((entry) => entry.line);

/** Fragments of issues above this number are new entries and hold one change (SG-COPY-01). Older entries keep their text. */
const ONE_CHANGE_FROM_ISSUE = 3140;

/** The issue that leads a fragment's file name (`where` is its path), or null for a released or unreleased line of news.de.json. */
function fragmentIssue(where: string): number | null {
  const match = /\/unreleased\/(\d+)-[^/]*\.json$/.exec(where);
  return match ? Number(match[1]) : null;
}

/** True for one sentence of at most 200 characters. The dots of "z. B.", "d. h.", "u. a.", "bzw." and "ca." do not end a sentence. */
function holdsOneChange(line: string): boolean {
  const sentences = line
    .replace(/\b(z|d|u)\. ?(B|h|a)\./g, "$1$2")
    .replace(/\b(bzw|ca)\./g, "$1")
    .split(/[.!?](?:\s|$)/);
  return line.length <= 200 && sentences.filter((part) => part.trim() !== "").length <= 1;
}

describe("US-DEV-06 the changelog lines", () => {
  // The lines no version holds yet (fragments and the unreleased lines of the file); none right after a news release.
  // Only the first line of a group carries its heading, so the open lines end where the first version begins.
  const firstReleased = NEWS_ENTRIES.findIndex((entry) => entry.heading?.version != null);
  const open = NEWS_ENTRIES.slice(0, firstReleased === -1 ? NEWS_ENTRIES.length : firstReleased);

  it("US-DEV-06 the unreleased lines of news.de.json come last of the open lines, in the file's order (newest first)", () => {
    const legacy = open.slice(open.length - news.unreleased.length);
    expect(legacy.map((entry) => entry.line)).toEqual(news.unreleased.map((entry) => entry.line));
    // The open lines lead the list under the heading without a version; right after a news release there are none
    // and the newest version leads.
    expect(NEWS_ENTRIES[0]?.heading).toEqual(
      open.length > 0
        ? { version: null, date: null }
        : { version: news.versions[0]?.version, date: news.versions[0]?.date },
    );
  });

  it("US-DEV-06 every fragment file of news/unreleased is a line of the list", () => {
    const files = Object.keys(import.meta.glob("../../../../news/unreleased/*.json"));
    expect(open.length - news.unreleased.length).toBe(files.length);
  });

  it("US-DEV-06 every line of the list is shown: none is left out for a missing area or kind", () => {
    const released = news.versions.reduce((sum, version) => sum + version.lines.length, 0);
    const files = Object.keys(import.meta.glob("../../../../news/unreleased/*.json")).length;
    expect(NEWS_ENTRIES).toHaveLength(files + news.unreleased.length + released);
  });
});

describe("US-DEV-06 the lines of the files carry an area and a kind", () => {
  const fragmentFiles = import.meta.glob<{ default: unknown }>(
    "../../../../news/unreleased/*.json",
    { eager: true },
  );
  const files = [
    ...Object.entries(fragmentFiles).map(([path, mod]) => ({ where: path, value: mod.default })),
    ...news.unreleased.map((value, index) => ({ where: `unreleased ${index + 1}`, value })),
    ...news.versions.flatMap((version) =>
      version.lines.map((value, index) => ({ where: `${version.version} ${index + 1}`, value })),
    ),
  ];

  it("US-DEV-06 every fragment, every unreleased line and every released line is a valid line object", () => {
    const invalid = files
      .filter((file) => lineObject(file.value) === null)
      .map((file) => file.where);
    expect(invalid).toEqual([]);
  });

  it("US-DEV-06 a line has no other field than title, line, area, kind and highlight", () => {
    const extra = files.filter((file) =>
      Object.keys(file.value as object).some(
        (key) => !["title", "line", "area", "kind", "highlight"].includes(key),
      ),
    );
    expect(extra.map((file) => file.where)).toEqual([]);
  });

  // Issue 2015: a line that bundled several changes in one text of 400 and more characters is split into one line for each
  // change. Each has a short title and one sentence, so the page shows a row (SG-LIST-04) and no clamp "Mehr anzeigen".
  const lineOf = (file: { value: unknown }) => (file.value as { line: string }).line;
  const titleOf = (file: { value: unknown }) => (file.value as { title?: string }).title;
  const titled = files.filter((file) => titleOf(file) !== undefined);

  it("US-DEV-06 · issue 2015 no line of the changelog needs the clamp: a bundle of changes is split into titled lines", () => {
    const tooLong = files.filter((file) => lineOf(file).length > 400).map((file) => file.where);
    expect(tooLong).toEqual([]);
  });

  it("US-DEV-06 · issue 2015 the split lines carry a title", () => {
    expect(titled.length).toBeGreaterThanOrEqual(45);
  });

  it("US-DEV-06 · SG-COPY-01 · issue 2015 a title is short and has no full stop at the end", () => {
    const bad = titled.filter((file) => {
      const title = titleOf(file) ?? "";
      return title.length > 40 || title !== title.trim() || /[.!?:;,]$/.test(title);
    });
    expect(bad.map((file) => file.where)).toEqual([]);
  });

  // Every entry has a title now (issue 3081), so the one-change rule applies to new fragments only: the released texts
  // and the fragments up to ONE_CHANGE_FROM_ISSUE are older entries and stay as written.
  it("US-DEV-06 · SG-COPY-01 · issue 3081 a new titled fragment holds one change: one sentence of at most 200 characters", () => {
    const bad = titled.filter((file) => {
      const issue = fragmentIssue(file.where);
      return issue !== null && issue > ONE_CHANGE_FROM_ISSUE && !holdsOneChange(lineOf(file));
    });
    expect(bad.map((file) => file.where)).toEqual([]);
  });

  it("US-DEV-06 · SG-COPY-01 · issue 3081 the one-change rule can fail: two sentences are rejected, one sentence passes", () => {
    expect(holdsOneChange("Eine Änderung. Noch eine Änderung.")).toBe(false);
    expect(holdsOneChange("x".repeat(201))).toBe(false);
    expect(holdsOneChange("Eine kurze Änderung.")).toBe(true);
    expect(holdsOneChange("Die Pflanze, z. B. eine Palme, wächst.")).toBe(true);
    expect(fragmentIssue("../../../../news/unreleased/3124-last-watering-always-shows.json")).toBe(
      3124,
    );
    expect(fragmentIssue("0.3.0 443")).toBeNull();
  });

  it("US-DEV-06 · issue 2015 the list shows the title of every titled line of the files", () => {
    const shown = NEWS_ENTRIES.filter((entry) => entry.title !== undefined).length;
    expect(shown).toBe(titled.length);
  });

  it("US-DEV-06 the area is one of the six areas and the kind one of the two kinds", () => {
    for (const entry of NEWS_ENTRIES) {
      expect(AREAS).toContain(entry.area);
      expect(KINDS).toContain(entry.kind);
    }
  });

  it("US-DEV-06 highlight stands only on features, and a group holds at most 3 highlights", () => {
    expect(
      NEWS_ENTRIES.filter((entry) => entry.highlight).every((entry) => entry.kind === "feature"),
    ).toBe(true);
    let group = "";
    const perGroup = new Map<string, number>();
    for (const entry of NEWS_ENTRIES) {
      if (entry.heading) group = entry.heading.version ?? "unreleased";
      if (entry.highlight) perGroup.set(group, (perGroup.get(group) ?? 0) + 1);
    }
    for (const count of perGroup.values()) expect(count).toBeLessThanOrEqual(3);
  });
});

describe("US-QS-27 the seen lines are identities, not a count (US-DEV-06)", () => {
  it("US-QS-27 every line has its own key, so a line is seen or not whatever its place in the list", () => {
    expect(new Set(ALL_KEYS).size).toBe(new Set(textsOf(NEWS_ENTRIES)).size);
    expect(lineKey("Eine Zeile.")).toBe(lineKey("Eine Zeile."));
    expect(lineKey("Eine Zeile.")).not.toBe(lineKey("Eine Zeile!"));
  });

  it("US-QS-27 a first visit shows nothing and records every line as seen", () => {
    expect(unseenEntries()).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(SEEN) ?? "null")).toEqual(ALL_KEYS);
  });

  it("US-QS-27 the unseen lines are the ones whose key is not stored, in display order", () => {
    unseenAt([1, 4]);
    expect(textsOf(unseenEntries())).toEqual(textsOf([at(1), at(4)]));
  });

  it("US-QS-27 a line merged later with a lower issue number is the unseen one, not the first lines (no prefix)", () => {
    // A fragment with a lower issue number sorts below the seen lines: the unseen line is in the middle of the list.
    unseenAt([10]);
    const unseen = unseenEntries();
    expect(textsOf(unseen)).toEqual([at(10).line]);
    expect(unseen[0]).not.toBe(NEWS_ENTRIES[0]);
  });

  it("US-DEV-06 markAllNewsSeen makes every line seen, for example when the page Neu was opened", () => {
    unseenAt([0, 1, 2]);
    expect(markAllNewsSeen()).toBe(true);
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 markKeysSeen adds keys and keeps the stored ones", () => {
    unseenAt([0, 1, 2]);
    expect(markKeysSeen([lineKey(at(1).line)])).toBe(true);
    expect(textsOf(unseenEntries())).toEqual(textsOf([at(0), at(2)]));
  });

  it("US-QS-27 a corrupt stored set counts as a first visit", () => {
    window.localStorage.setItem(SEEN, "viele");
    expect(unseenEntries()).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(SEEN) ?? "null")).toEqual(ALL_KEYS);
  });

  it("US-QS-27 the stored set is capped: the keys of lines that are gone go first, then the oldest", () => {
    const current = new Set(["c1", "c2", "c3"]);
    const stored = ["s1", "s2", "s3", "s4", "c1", "c2", "c3"];
    expect(capSeen(stored, current, 4)).toEqual(["s4", "c1", "c2", "c3"]);
    expect(capSeen(stored, current, 10)).toEqual(stored);
    expect(SEEN_CAP).toBe(1000);
  });

  it("US-DEV-06 the count of the rule before is migrated once: its first unseen lines stay unseen, the rest count as seen", () => {
    window.localStorage.setItem(LEGACY, String(NEWS_ENTRIES.length - 3));
    expect(textsOf(unseenEntries())).toEqual(textsOf(NEWS_ENTRIES.slice(0, 3)));
    expect(window.localStorage.getItem(LEGACY)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(SEEN) ?? "null")).toHaveLength(
      NEWS_ENTRIES.length - 3,
    );
  });

  it("US-DEV-06 a stored count above the list (lines were taken back) makes every line new when migrated", () => {
    window.localStorage.setItem(LEGACY, "9999");
    expect(unseenEntries()).toHaveLength(NEWS_ENTRIES.length);
  });

  it("US-DEV-06 storage that throws shows nothing and does not throw", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(() => unseenEntries()).not.toThrow();
    expect(unseenEntries()).toEqual([]);
    expect(markKeysSeen(ALL_KEYS)).toBe(false);
  });
});

describe("US-QS-27 the banner's batch and its session", () => {
  it("US-QS-27 the batch is the unseen lines, and it shows again on the next visit in the same session", () => {
    unseenAt([0, 1, 2]);
    const first = bannerBatch();
    expect(textsOf(first)).toEqual(textsOf(NEWS_ENTRIES.slice(0, 3)));
    // Leaving Heute and coming back in the same session: nothing has ended, so the batch is there again.
    expect(textsOf(bannerBatch())).toEqual(textsOf(first));
    expect(unseenEntries()).toHaveLength(3);
  });

  it("US-QS-27 a batch that was shown in an earlier session counts as seen and does not return", () => {
    unseenAt([0, 1, 2]);
    expect(bannerBatch()).toHaveLength(3);
    window.sessionStorage.clear(); // a later session
    expect(bannerBatch()).toEqual([]);
    expect(unseenEntries()).toEqual([]);
  });

  it("US-QS-27 a line that came after the shown batch shows as a new batch in the next session", () => {
    unseenAt([0, 1, 2]);
    expect(bannerBatch()).toHaveLength(3);
    window.sessionStorage.clear();
    // Line 7 arrives between the sessions: it was seen before, now it is unseen and not part of the old batch.
    unseenAt([0, 1, 2, 7]);
    expect(textsOf(bannerBatch())).toEqual([at(7).line]);
  });

  it("US-QS-27 ending the banner (Neuerungen ansehen or Hinweis ausblenden) ends it on this visit and for every later one", () => {
    unseenAt([0, 1, 2]);
    const batch = bannerBatch();
    expect(endBanner(batch)).toBe(true);
    expect(bannerBatch()).toEqual([]);
    window.sessionStorage.clear();
    expect(bannerBatch()).toEqual([]);
  });

  it("US-QS-27 nothing to show records no session and no batch", () => {
    markAllNewsSeen();
    expect(bannerBatch()).toEqual([]);
    expect(window.sessionStorage.getItem("pflanzendex.news-banner-session")).toBeNull();
  });
});

describe("US-QS-27 the identity of a line object is the hash of its text", () => {
  it("US-QS-27 a line with an unchanged text keeps its key when its area, kind or highlight differ", () => {
    const text = "Eine Zeile, die schon gesehen ist.";
    const empty = { unreleased: [], versions: [] };
    const first = newsEntries(empty, [
      { name: "1-a.json", line: text, area: "Heute", kind: "feature" },
    ]);
    const second = newsEntries(empty, [
      { name: "1-a.json", line: text, area: "Überall", kind: "feature", highlight: true },
    ]);
    expect(lineKey(second[0]?.line ?? "")).toBe(lineKey(first[0]?.line ?? ""));
  });

  it("US-QS-27 a line with a changed text is a new line and shows as unseen", () => {
    expect(lineKey("Eine Zeile.")).not.toBe(lineKey("Eine Zeile"));
    // Every line is seen but the first one: a rewritten first line has a key that is not stored.
    window.localStorage.setItem(SEEN, JSON.stringify(ALL_KEYS.slice(1)));
    expect(textsOf(unseenEntries())).toEqual([at(0).line]);
  });

  it("US-QS-27 the key of a listed line is the key of its text", () => {
    expect(ALL_KEYS).toEqual(NEWS_ENTRIES.map((entry) => lineKey(entry.line)));
  });
});

describe("US-DEV-06 a release keeps the identity of its lines", () => {
  it("US-DEV-06 a release moves the lines into a version and their keys stay the same, so they are not new", () => {
    const before = {
      unreleased: [
        { line: "Alt A", area: "Heute", kind: "fix" },
        { line: "Alt B", area: "Konto", kind: "feature" },
      ],
      versions: [
        {
          version: "1.0.0",
          date: "2026-10-01",
          lines: [{ line: "Vorher", area: "Heute", kind: "fix" }],
        },
      ],
    } as Parameters<typeof newsEntries>[0];
    const fragments = [
      { name: "1490-neu.json", line: "Neu", area: "Heute", kind: "feature" },
    ] as const;
    const plan = planRelease({ news: before, fragments, version: "1.1.0", date: "2026-11-06" });
    const keysBefore = newsEntries(before, fragments).map((entry) => lineKey(entry.line));
    const keysAfter = newsEntries(plan.news, []).map((entry) => lineKey(entry.line));
    expect(keysAfter).toEqual(keysBefore);
  });
});
