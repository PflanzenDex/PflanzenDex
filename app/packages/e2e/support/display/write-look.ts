import type { Locator, Page, Route } from "@playwright/test";
import { expect } from "../fixtures";

// US-QS-32, US-QS-07 (issue 1650): the reading of the pending look and of the focus around a write. While a write runs,
// the control that was tapped stays focused, is `aria-disabled` (never `disabled`), is busy and shows a spinner next to its
// unchanged label; no other control looks pending or dimmed. After the write the focus is never on the body.

export const check = expect.configure({ soft: true, timeout: 3_000 });

/** Holds every write of the app until `release`, so that the pending look can be read. */
export async function writeGate(page: Page) {
  let open: Promise<void> = Promise.resolve();
  let release = (): void => {};
  await page.route("**/*", async (route: Route) => {
    const write = ["POST", "PUT", "PATCH", "DELETE"].includes(route.request().method());
    if (write && !route.request().url().includes("/openid-connect/")) await open;
    await route.fallback();
  });
  return {
    hold: () => {
      open = new Promise<void>((resolve) => (release = resolve));
    },
    release: () => release(),
  };
}

export type Gate = Awaited<ReturnType<typeof writeGate>>;

/** What a control says and shows about a write; a select has its spinner beside it, not inside. */
const lookOf = (control: Locator) =>
  control.evaluate((el) => ({
    disabled: el.hasAttribute("disabled"),
    ariaDisabled: el.getAttribute("aria-disabled") === "true",
    busy: el.getAttribute("aria-busy") === "true",
    spinner:
      el.querySelector(".animate-spin") !== null ||
      el.nextElementSibling?.classList.contains("animate-spin") === true,
    focused: el === document.activeElement,
  }));

// Set `WRITE_FOCUS_SHOTS` to a directory to keep pictures of each pending look, light and dark.
export const SHOTS = process.env["WRITE_FOCUS_SHOTS"];

async function shoot(page: Page, control: Locator, what: string): Promise<void> {
  if (!SHOTS) return;
  await control.scrollIntoViewIfNeeded();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({
      path: `${SHOTS}/${what.replaceAll(" ", "-")}-${colorScheme}.png`,
      animations: "disabled",
    });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

const PENDING = { disabled: false, ariaDisabled: true, busy: true, spinner: true, focused: true };
const AT_REST = {
  disabled: false,
  ariaDisabled: false,
  busy: false,
  spinner: false,
  focused: false,
};

/** Where the focus is: "BODY", or the tag and the name of the element. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "BODY";
    const name = el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 40) ?? "";
    return `${el.tagName} ${name}`;
  });

/** Where the top bar of the control's layer puts the title; `null` outside a top bar. */
const titlePlace = (control: Locator) =>
  control.evaluate((el) => el.closest("[data-top-bar]")?.getAttribute("data-title") ?? null);

export type Press = {
  control: Locator;
  what: string;
  /** Controls that must stay at rest while the write runs. */
  others?: Locator[];
  /** What starts the write, for a control that Enter does not press (a select). */
  act?: () => Promise<unknown>;
};

/**
 * Presses `control` (or does `act`) while its write is held, checks the one pending look on it and that `others` stay at
 * rest, then lets the write through. The control is marked first: its name changes while it is pending.
 */
export async function pressHeld(page: Page, gate: Gate, press: Press): Promise<void> {
  const { control, what, others = [], act = () => page.keyboard.press("Enter") } = press;
  for (const other of others)
    await other.evaluate((el, name) => el.setAttribute("data-other", name), what);
  await control.evaluate((el, name) => el.setAttribute("data-tapped", name), what);
  await shoot(page, control, `${what} rest`);
  const atRest = await titlePlace(control);
  gate.hold();
  await control.focus();
  await act();
  const tapped = page.locator(`[data-tapped="${what}"]`);
  await check.poll(() => lookOf(tapped), `${what}: the pending look`).toEqual(PENDING);
  // The spinner does not push the title of a layer to another row while the write runs (SG-SHEET-04).
  check(await titlePlace(tapped), `${what}: the title stays in its place`).toBe(atRest);
  for (const other of await page.locator(`[data-other="${what}"]`).all())
    check(await lookOf(other), `${what}: a control that was not tapped stays at rest`).toEqual(
      AT_REST,
    );
  await shoot(page, tapped, what);
  gate.release();
}

/** After a write the focus is on an element of the page, never on the body. */
export async function expectFocusKept(page: Page, what: string): Promise<void> {
  await page.waitForLoadState("networkidle");
  await check.poll(() => page.locator('[aria-busy="true"]').count(), `${what}: busy`).toBe(0);
  await check.poll(() => focused(page), `${what}: the focus fell to the body`).not.toBe("BODY");
}
