// US-DEV-06 (#1486): the release tool writes news.de.json and deletes the fragments. The rules themselves are tested in
// app/packages/web/src/news/news-lines.test.ts; these tests run the file system part in throwaway folders.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { after } from "node:test";
import layout from "../../app/config/lint/layout.config.mjs";
import {
  FRAGMENT_DIR,
  isFragmentName,
} from "../../app/packages/web/src/app/destinations/account-area/whats-new/news-lines.mjs";
import {
  cutRelease,
  formatNews,
  localDate,
  main,
  NEWS_FILE,
  readUnreleased,
} from "./news-release.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const made = [];
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** A throwaway repo root with news.de.json and the given fragment files (name -> content); fragments null = no folder. */
function repoWith(news, fragments = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "news-release-"));
  made.push(root);
  mkdirSync(path.join(root, path.dirname(NEWS_FILE)), { recursive: true });
  writeFileSync(path.join(root, NEWS_FILE), formatNews(news));
  mkdirSync(path.join(root, FRAGMENT_DIR), { recursive: true });
  for (const [name, content] of Object.entries(fragments)) {
    writeFileSync(path.join(root, FRAGMENT_DIR, name), content);
  }
  return root;
}

/** A line object as a fragment or a released line holds it (US-DEV-06, #2409). */
const entry = (line, area = "Heute", kind = "feature", highlight = false) => ({
  line,
  area,
  kind,
  ...(highlight ? { highlight: true } : {}),
});
const fragment = (...args) => `${JSON.stringify(entry(...args))}\n`;

/** main with its output collected: the exit code, what it printed and what it warned about. */
function runMain(argv, root) {
  const out = [];
  const warn = [];
  const code = main(argv, root, {
    log: (text) => out.push(text),
    warn: (text) => warn.push(text),
    error: (text) => warn.push(text),
  });
  return { code, out: out.join("\n"), warn: warn.join("\n") };
}

const readNews = (root) => JSON.parse(readFileSync(path.join(root, NEWS_FILE), "utf8"));
const fragmentNames = (root) => readdirSync(path.join(root, FRAGMENT_DIR)).sort();

test("US-DEV-06 the release moves the fragments and the unreleased lines into the version with their fields and deletes the fragments", () => {
  const root = repoWith(
    {
      unreleased: [entry("Alt", "Konto", "fix")],
      versions: [{ version: "1.0.0", date: "2026-10-01", lines: [entry("V0")] }],
    },
    {
      "1490-neu.json": fragment("Neu", "Sammlung", "feature", true),
      "1480-aelter.json": fragment("Älter", "Freunde", "fix"),
    },
  );
  cutRelease({ root, version: "1.1.0", date: "2026-11-06" });
  assert.deepEqual(readNews(root), {
    unreleased: [],
    versions: [
      {
        version: "1.1.0",
        date: "2026-11-06",
        lines: [
          entry("Neu", "Sammlung", "feature", true),
          entry("Älter", "Freunde", "fix"),
          entry("Alt", "Konto", "fix"),
        ],
      },
      { version: "1.0.0", date: "2026-10-01", lines: [entry("V0")] },
    ],
  });
  assert.deepEqual(fragmentNames(root), []);
});

test("US-DEV-06 a line without a highlight has no highlight field in the written file", () => {
  const root = repoWith({ unreleased: [], versions: [] }, { "1490-neu.json": fragment("Neu") });
  cutRelease({ root, version: "1.1.0", date: "2026-11-06" });
  assert.deepEqual(Object.keys(readNews(root).versions[0].lines[0]), ["line", "area", "kind"]);
});

test("US-DEV-06 a version that exists already is refused, and nothing is written or deleted", () => {
  const news = {
    unreleased: [],
    versions: [{ version: "1.0.0", date: "2026-10-01", lines: [entry("V0")] }],
  };
  const root = repoWith(news, { "1490-neu.json": fragment("Neu") });
  const before = readFileSync(path.join(root, NEWS_FILE), "utf8");
  assert.throws(() => cutRelease({ root, version: "1.0.0", date: "2026-11-06" }), /exists already/);
  assert.equal(readFileSync(path.join(root, NEWS_FILE), "utf8"), before);
  assert.deepEqual(fragmentNames(root), ["1490-neu.json"]);
});

test("US-DEV-06 a fragment without a line blocks the release, and nothing is written", () => {
  const root = repoWith(
    { unreleased: [entry("Alt")], versions: [] },
    { "1490-leer.json": fragment(" ") },
  );
  const before = readFileSync(path.join(root, NEWS_FILE), "utf8");
  assert.throws(
    () => cutRelease({ root, version: "1.1.0", date: "2026-11-06" }),
    /1490-leer\.json/,
  );
  assert.equal(readFileSync(path.join(root, NEWS_FILE), "utf8"), before);
  assert.deepEqual(fragmentNames(root), ["1490-leer.json"]);
});

test("US-DEV-06 a fragment without a valid area or kind blocks the release, and nothing is written", () => {
  const root = repoWith(
    { unreleased: [], versions: [] },
    {
      "1490-gut.json": fragment("Gut"),
      "1491-ohne-bereich.json": '{ "line": "Ohne Bereich", "kind": "feature" }\n',
      "1492-ohne-art.json": '{ "line": "Ohne Art", "area": "Heute" }\n',
      "1493-falscher-bereich.json": '{ "line": "Falsch", "area": "Pflanzen", "kind": "fix" }\n',
      "1494-nur-text.json": '{ "line": "Nur Text" }\n',
      "1495-kaputt.json": "kein JSON",
    },
  );
  const before = readFileSync(path.join(root, NEWS_FILE), "utf8");
  assert.throws(
    () => cutRelease({ root, version: "1.1.0", date: "2026-11-06" }),
    (error) =>
      [
        "1491-ohne-bereich",
        "1492-ohne-art",
        "1493-falscher-bereich",
        "1494-nur-text",
        "1495-kaputt",
      ].every((name) => error.message.includes(name)) && !error.message.includes("1490-gut"),
  );
  assert.equal(readFileSync(path.join(root, NEWS_FILE), "utf8"), before);
  assert.equal(fragmentNames(root).length, 6);
});

test("US-DEV-06 a highlight on a fix blocks the release", () => {
  const root = repoWith(
    { unreleased: [], versions: [] },
    {
      "1490-fix.json": '{ "line": "Fix", "area": "Heute", "kind": "fix", "highlight": true }\n',
    },
  );
  assert.throws(() => cutRelease({ root, version: "1.1.0", date: "2026-11-06" }), /1490-fix\.json/);
  assert.deepEqual(fragmentNames(root), ["1490-fix.json"]);
});

test("US-DEV-06 files in the folder that are not fragments are left alone", () => {
  const root = repoWith(
    { unreleased: [], versions: [] },
    {
      "1490-neu.json": fragment("Neu"),
      "README.md": "# Hinweis",
      "notes.txt": "x",
    },
  );
  cutRelease({ root, version: "1.1.0", date: "2026-11-06" });
  assert.deepEqual(fragmentNames(root), ["README.md", "notes.txt"]);
  assert.deepEqual(readNews(root).versions[0].lines, [entry("Neu")]);
});

test("US-DEV-06 a missing fragment folder counts as no fragments, the legacy lines still move", () => {
  const root = repoWith({
    unreleased: [entry("Alt A", "Konto", "fix"), entry("Alt B", "Heute", "feature")],
    versions: [],
  });
  rmSync(path.join(root, FRAGMENT_DIR), { recursive: true });
  assert.deepEqual(readUnreleased(root).fragments, []);
  cutRelease({ root, version: "1.1.0", date: "2026-11-06" });
  assert.deepEqual(readNews(root).versions[0].lines, [
    entry("Alt A", "Konto", "fix"),
    entry("Alt B", "Heute", "feature"),
  ]);
});

test("US-DEV-06 the fragments are read with their fields and their file name", () => {
  const root = repoWith(
    { unreleased: [], versions: [] },
    {
      "1490-neu.json": fragment("Neu", "Entdecken", "feature", true),
      "1491-kaputt.json": "kein JSON",
    },
  );
  assert.deepEqual(readUnreleased(root).fragments, [
    { name: "1490-neu.json", ...entry("Neu", "Entdecken", "feature", true) },
    { name: "1491-kaputt.json", line: null },
  ]);
});

test("US-DEV-06 the news file is written in the format it has, so a release changes only the lines", () => {
  const real = readFileSync(path.join(ROOT, NEWS_FILE), "utf8");
  assert.equal(formatNews(JSON.parse(real)), real);
});

test("US-DEV-06 the release date is the local calendar date, not the UTC date", () => {
  assert.equal(localDate(new Date(2026, 10, 6, 23, 30)), "2026-11-06");
  assert.equal(localDate(new Date(2026, 0, 1, 0, 5)), "2026-01-01");
});

test("US-DEV-06 the layout collection of the fragment folder and the fragment name rule agree", () => {
  const rule = layout.dirs.find((entry) => entry.path === FRAGMENT_DIR);
  assert.ok(rule?.collection, "the layout config names the fragment folder as a collection");
  for (const name of [
    "1486-news-entries.json",
    "1-a.json",
    "1486.json",
    "news.de.json",
    "1486-News.json",
    "1486-a.json.bak",
    "x-1486-a.json",
  ]) {
    assert.equal(rule.collection.test(name), isFragmentName(name), name);
  }
});

test("US-DEV-06 main reports a missing VERSION with exit code 2 and a bad version with 1", () => {
  assert.equal(runMain(["node", "news-release.mjs"], ROOT).code, 2);
  const root = repoWith({ unreleased: [entry("Alt")], versions: [] });
  assert.equal(runMain(["node", "news-release.mjs", "v1.1.0"], root).code, 1);
  assert.deepEqual(readNews(root).unreleased, [entry("Alt")]);
});

test("US-DEV-06 main lists the proposed highlights of the version and does not warn at 3 or fewer", () => {
  const root = repoWith(
    { unreleased: [], versions: [] },
    {
      "1490-a.json": fragment("Erste Neuerung", "Heute", "feature", true),
      "1491-b.json": fragment("Zweite Neuerung", "Konto", "feature", true),
      "1492-c.json": fragment("Dritte Neuerung", "Freunde", "feature", true),
      "1493-d.json": fragment("Kleinigkeit", "Heute", "fix"),
    },
  );
  const { code, out, warn } = runMain(["node", "news-release.mjs", "1.1.0"], root);
  assert.equal(code, 0);
  assert.match(out, /holds 4 line\(s\)/);
  assert.match(out, /3 proposed highlight\(s\)/);
  for (const text of ["Erste Neuerung", "Zweite Neuerung", "Dritte Neuerung"])
    assert.match(out, new RegExp(text));
  assert.doesNotMatch(out, /Kleinigkeit\n|Kleinigkeit$/m);
  assert.equal(warn, "");
});

test("US-DEV-06 main warns when more than 3 highlights are proposed and still cuts the release", () => {
  const root = repoWith(
    { unreleased: [], versions: [] },
    Object.fromEntries(
      [1, 2, 3, 4].map((n) => [
        `149${n}-h.json`,
        fragment(`Highlight ${n}`, "Heute", "feature", true),
      ]),
    ),
  );
  const { code, warn } = runMain(["node", "news-release.mjs", "1.1.0"], root);
  assert.equal(code, 0);
  assert.match(warn, /4 highlights/);
  assert.match(warn, /at most 3/);
  assert.equal(readNews(root).versions[0].lines.filter((line) => line.highlight).length, 4);
});

test("US-DEV-06 main says so when the version has no proposed highlight", () => {
  const root = repoWith({ unreleased: [], versions: [] }, { "1490-neu.json": fragment("Neu") });
  const { code, out, warn } = runMain(["node", "news-release.mjs", "1.1.0"], root);
  assert.equal(code, 0);
  assert.match(out, /no proposed highlight/);
  assert.equal(warn, "");
});
