import type { Page } from "@playwright/test";
import { settleWhenShown } from "../../one-screen/fit.settle";
import { sheetOf } from "../judge";
import { dialogsOf, headerOf, slotsOf } from "./facts.page";

// The bounded wait before the facts of a page are read (US-QS-32, issue 3271): the facts are read once, and on a slow runner the
// settle before them can return while the page still loads its code and its data. It waits for what the judge expects and reads
// with the same functions; what never comes is not raised here, the judge names it with its own message.

/** What the judge expects on the page besides its heading, which every page has. */
interface Expected {
  /** The bottom bar: the screen belongs to a destination. */
  bar: boolean;
  /** The back chevron: the screen has a parent. A sheet of the address or an open dialog has its own way out. */
  chevron: boolean;
}

/** Only the heading is waited for. */
export const HEADING_ONLY: Expected = { bar: false, chevron: false };

// A page that renders later than this is read as it is.
const RENDER_WAIT_MS = 10_000;

async function rendered(page: Page, expected: Expected): Promise<boolean> {
  const { heading, back } = await headerOf(page);
  if (heading === null) return false;
  if (expected.bar && (await slotsOf(page)).length === 0) return false;
  if (!expected.chevron || back !== null || sheetOf(page.url()) !== null) return true;
  return (await dialogsOf(page)).length > 0;
}

/**
 * After `settle`: waits until the page shows what is expected of it, at most `timeout`, and settles again when it had to wait.
 * Returns whether it shows it.
 */
export function settleRendered(
  page: Page,
  expected: Expected,
  timeout: number = RENDER_WAIT_MS,
): Promise<boolean> {
  return settleWhenShown(page, () => rendered(page, expected), timeout);
}
