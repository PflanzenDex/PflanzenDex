import { texts } from "@/shared/lib/text-rules/texts";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle } from "@/shared/testing/story-frame/table-measure";
import { ROW_HEIGHT } from "@/shared/patterns/elements/swipe-card/decision-row/decision-row.measure";
import table from "../../../../swap.de.json";
import { CARD, partsOf, TOLERANCE } from "./deck-fit.play";

const t = texts(table);

/** How far inside the banner the play probes what covers it: clear of its border and its rounded corners. */
const PROBE_INSET = 8;

/**
 * The error of a refused undo of a Yes (issue 3002, US-TAU-02, P-10): the banner stands whole in the window and nothing lies over
 * it, at the top and at the end of the page. The pinned decision row did cover its lower part. It stands above the row and its
 * three buttons, so the keeper reads the error and still reaches the buttons, and it takes no height of the row (issue 3072).
 */
export async function judgeUndoError(canvas: HTMLElement): Promise<void> {
  const first = must(canvas.querySelector(CARD), "the card of the deck");
  if (!hasLayout(first)) return;
  const yes = must(
    canvas.querySelector<HTMLButtonElement>(`button[aria-label^="${t("stamp.yes")}:"]`),
    `the button ${t("stamp.yes")}`,
  );
  yes.click();
  const undo = () => canvas.querySelector<HTMLButtonElement>("[data-result-line] button");
  await waitUntil(() => undo() !== null, "the button Rückgängig");
  must(undo(), "the button Rückgängig").click();
  await waitUntil(() => canvas.querySelector('[role="alert"]') !== null, "the error banner");
  const banner = must(canvas.querySelector('[role="alert"]'), "the error banner");
  // The row and its buttons are read after the Yes: the card is the next one by now, the row below it is the same.
  const { row, buttons } = partsOf(canvas);
  const rowHeight = () => boxOf(row).bottom - boxOf(row).top;
  for (const top of [0, document.documentElement.scrollHeight]) {
    window.scrollTo(0, top);
    await settle();
    const box = boxOf(banner);
    check(
      box.top >= 0 && box.bottom <= window.innerHeight,
      `the banner is in the window at scroll ${top}: it spans ${box.top} to ${box.bottom} px of ${window.innerHeight} px`,
    );
    const middle = (box.left + box.right) / 2;
    const probes: [string, number, number][] = [
      ["upper edge", middle, box.top + PROBE_INSET],
      ["lower edge", middle, box.bottom - PROBE_INSET],
      ["left edge", box.left + PROBE_INSET, (box.top + box.bottom) / 2],
      ["right edge", box.right - PROBE_INSET, (box.top + box.bottom) / 2],
    ];
    for (const [where, x, y] of probes) {
      const hit = document.elementFromPoint(x, y);
      check(
        hit !== null && banner.contains(hit),
        `the ${where} of the banner is covered at scroll ${top}: it spans ${box.top} to ${box.bottom} px`,
      );
    }
    check(
      Math.abs(rowHeight() - ROW_HEIGHT) <= TOLERANCE,
      `the error takes no height of the decision row at scroll ${top}: it is ${rowHeight()} px high, not ${ROW_HEIGHT} px`,
    );
    const below = [
      { label: "the decision row", top: boxOf(row).top },
      ...buttons.map(({ label, element }) => ({
        label: `the button ${label}`,
        top: boxOf(element).top,
      })),
    ];
    for (const { label, top: edge } of below)
      check(
        box.bottom <= edge + TOLERANCE,
        `the banner ends above ${label} at scroll ${top}: it ends at ${box.bottom} px, ${label} starts at ${edge} px`,
      );
  }
  window.scrollTo(0, 0);
}
