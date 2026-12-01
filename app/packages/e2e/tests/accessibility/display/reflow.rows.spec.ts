import type { Page, TestInfo } from "@playwright/test";
import { answerReads, wishReads } from "../../../support/display/answer-reads";
import { layoutProblems, signInToApp } from "../../../support/display/display";
import type { TestAccount } from "../../../support/account";
import { expect, test } from "../../../support/fixtures";

// US-QS-15 (issue 1903, SG-TYPE-04, SG-TYPE-05): rows and cards of the sheets at 200 % text on the phone widths of the device
// check (393, 424 and 430 px) and at 360 px, in the style of the FR-BES-23 test of reflow.spec.ts. The reads come from fixtures
// (like today-layout.spec.ts), so the layout depends on the names and lengths only. The text size is set the way the one-screen
// gate sets it (`html { font-size: 200% }`). The file is separate because reflow.spec.ts stands at the 200 lines of max-lines.
const WIDTHS = [360, 393, 424, 430];

/** Signs in, opens the sheet at its address with the reads answered, and sets 200 % text; a phone-width test only. */
async function openSheet(
  who: { page: Page; account: TestAccount; info: TestInfo },
  path: string,
  reads: Record<string, unknown>,
): Promise<void> {
  const { page, account, info } = who;
  test.skip(info.project.name !== "mobil", "the sheets are phone layers: a phone width");
  await signInToApp(page, account);
  await answerReads(page, reads);
  await page.goto(path);
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
}

const due = (specimenId: string, name: string, last: string | null, intervalDays: number) => ({
  specimenId,
  name,
  intervalDays,
  lastWateredOn: last,
  daysSince: last ? 12 : 0,
});

/** What a row of the open sheet keeps at 200 % text: the width of its text column (in rem of the root font size) and its place inside the row. */
type RowFit = { name: string; textRem: number; inside: boolean };

/**
 * The rows of the open sheet that the page shows. `round`: a due plant with the round check before its text (US-QS-18, issue
 * 2434), whose button is named "<name> als gegossen eintragen"; the text takes the rest of the row, no button sits at its end.
 * `box`: a row that is a label with a checkbox, as in the selection mode of the due plants and in the plant picker.
 */
function rowFits(page: Page, kind: "round" | "box"): Promise<RowFit[]> {
  return page.evaluate((kind) => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const rect = (el: Element | null) => el?.getBoundingClientRect() ?? new DOMRect();
    // An element of the other view of the sheet is not shown and has no box.
    const shown = (list: Element[]) => list.filter((el) => el.getBoundingClientRect().width > 0);
    if (kind === "box") {
      const labels = document.querySelectorAll("[role=dialog] label:has(input[type=checkbox])");
      return shown(Array.from(labels)).map((label) => {
        const [text, box, row] = [label.querySelector(":scope > span"), label, label.parentElement];
        return {
          name: (label.textContent ?? "").slice(0, 20),
          textRem: rect(text).width / rem,
          inside: rect(text).right <= rect(box).right + 1 && rect(box).right <= rect(row).right + 1,
        };
      });
    }
    const checks = Array.from(document.querySelectorAll("[role=dialog] button")).filter((b) =>
      b.getAttribute("aria-label")?.endsWith(" als gegossen eintragen"),
    );
    return shown(checks).map((check) => {
      const [text, row] = [check.nextElementSibling, check.parentElement];
      const swipe = row?.parentElement ?? null;
      return {
        name: (check.getAttribute("aria-label") ?? "").slice(0, 20),
        textRem: rect(text).width / rem,
        inside: rect(text).right <= rect(row).right + 1 && rect(row).right <= rect(swipe).right + 1,
      };
    });
  }, kind);
}

test.describe("US-QS-15 due watering rows at 200 % text (issue 1903)", () => {
  const DUE = {
    due: [
      due("s1", "Echte Aloe – Zweiter Ableger", null, 42),
      due("s2", "Schmetterlingsorchidee", "2026-10-01", 14),
      due("s3", "Efeu", "2026-10-02", 5),
    ],
  };

  /** The text column keeps four rem and the row stays inside at every width; the page has no layout problem (issue 1903). */
  async function expectRowsFit(page: Page, kind: "round" | "box"): Promise<void> {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      const rows = await rowFits(page, kind);
      expect(rows).toHaveLength(3);
      for (const row of rows) {
        // One letter per line was a column of 25 px (under one rem); a name keeps at least four rem.
        expect(row.textRem, `${width} px: the text column of ${row.name}`).toBeGreaterThan(4);
        expect(row.inside, `${width} px: ${row.name} stays inside its row`).toBe(true);
      }
      expect(await layoutProblems(page), `${width} px`).toEqual([]);
    }
  }

  test("US-QS-15 · US-QS-18 the name of a due plant keeps its column beside the round check, and the row stays inside at 360 to 430 px", async ({
    page,
    account,
  }, info) => {
    await openSheet({ page, account, info }, "/today?sheet=watering", { "/watering/due": DUE });
    await expect(page.getByRole("button", { name: /^Efeu als gegossen eintragen$/ })).toBeVisible();
    await expectRowsFit(page, "round");
  });

  test("US-QS-15 · US-QS-18 in the selection mode the name keeps its column beside the box, and the row stays inside at 360 to 430 px", async ({
    page,
    account,
  }, info) => {
    await openSheet({ page, account, info }, "/today?sheet=watering", { "/watering/due": DUE });
    // The boxes show in the selection mode only, which "Mehrere auswählen" starts from two due plants.
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await page.getByRole("button", { name: "Mehrere auswählen" }).click();
    await expect(page.getByRole("checkbox", { name: /Efeu/ })).toBeVisible();
    await expectRowsFit(page, "box");
  });
});

test.describe("US-QS-15 the wish card at 200 % text (issue 1903)", () => {
  for (const stored of [false, true]) {
    test(`US-QS-15 a long picture address stays inside the card at 360 to 430 px (${stored ? "stored" : "external"} picture)`, async ({
      page,
      account,
    }, info) => {
      const path = "/collection?view=wishlist&sheet=wish-w1";
      await openSheet({ page, account, info }, path, wishReads(stored));
      const card = page.getByRole("dialog").locator("li").first();
      await expect(card.getByText(/^Quelle: Anna Beispiel/)).toBeVisible();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        const fit = await card.evaluate((el) => {
          const edge = el.getBoundingClientRect().right;
          const texts = Array.from(el.querySelectorAll("h2, figcaption, p"));
          const right = texts.map((e) => e.getBoundingClientRect().right);
          return { overflow: el.scrollWidth - el.clientWidth, farthest: Math.max(...right) - edge };
        });
        expect(fit.overflow, `${width} px: the card scrolls sideways`).toBeLessThanOrEqual(0);
        expect(fit.farthest, `${width} px: a text sticks out of the card`).toBeLessThanOrEqual(1);
      }
    });
  }
});

test.describe("US-QS-15 the plant picker of 'Behandlung planen' at 200 % text (issue 1903)", () => {
  const plants = ["Birkenfeige", "Schmetterlingsorchidee", "Efeutute – Ampel"].map((name, i) => ({
    id: `p${i}`,
    name,
    location: "Wohnzimmer Fenster",
  }));

  test("US-QS-15 the search field and the location have a line each at full width, and a name keeps its column beside its box", async ({
    page,
    account,
  }, info) => {
    const reads = { "/specimens/treatable": { specimens: plants } };
    await openSheet({ page, account, info }, "/today?sheet=plan", reads);
    const search = page.getByRole("searchbox", { name: "Pflanze suchen" });
    const place = page.getByRole("combobox", { name: "Standort" });
    await expect(search).toBeVisible();
    // A placeholder that does not fit ends with an ellipsis, not with a cut letter.
    await expect(search).toHaveCSS("text-overflow", "ellipsis");
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const [s, p] = [await search.boundingBox(), await place.boundingBox()];
      const below = s && p && p.y >= s.y + s.height;
      expect(below, `${width} px: the location lies below the search`).toBe(true);
      const same = s && p && Math.abs(s.width - p.width) <= 1;
      expect(same, `${width} px: the search and the location are full width`).toBe(true);
      for (const row of await rowFits(page, "box"))
        expect(row.textRem, `${width} px: the name column of ${row.name}`).toBeGreaterThan(4);
      expect(await layoutProblems(page), `${width} px`).toEqual([]);
    }
  });
});
