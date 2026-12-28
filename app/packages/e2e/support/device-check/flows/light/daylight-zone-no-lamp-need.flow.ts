import type { Locator, Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";

// US-LIC-06 (issue 3041, q-257): the switch "Tageslicht reicht" of a light zone takes effect with "Sichern", and a daylight
// zone raises no lamp need. The flow reads the count of "Bedarf" on the equipment view, turns the switch of Zone 2 to the other
// state, saves, reads the count again and turns the switch back in the finally block. The switch and the count run in two
// browser contexts of the same account, and a read counts only when two reads a second apart show the same text.
// The account is Clara (`test3`): two of her plants stand in Zone 2 ("Regal") and no lamp of hers is assigned there, so Zone 2
// raises a lamp need until the switch is on. The screen light-zone-edit is signed in as Ben (`test2`), whose Zone 2 holds no
// plant and no wish, so his count never moves; the page of the cell only settles the screen. The equipment view shows the
// count only for an account with devices (Anna, `test`, has none and shows "Noch kein Gerät erfasst").

const ACCOUNT = "test3";
const ZONE = /^Zone 2\b/;
const LOCK = "light-zone";
const NEED = /Bedarf\s+(\d+)\s+offen/;
const SHORT_MS = 10_000;
const LONG_MS = 20_000;

/** A read of the count: the number, or null with the page text that was shown instead (for the detail of a failed check). */
type Reading = { count: number | null; text: string };

const switchOf = (page: Page): Locator => page.getByRole("switch", { name: /^Tageslicht reicht/ });

/** The switch of Zone 2 in its sheet; opens the sheet from the list of zones when the sheet is not open. */
async function openZone(page: Page, base: string): Promise<Locator> {
  const sw = switchOf(page);
  if (await sw.isVisible().catch(() => false)) return sw;
  await page.goto(`${base}/collection?view=plants&manage=locations`);
  await settle(page);
  await page.getByRole("button", { name: ZONE }).first().click({ timeout: LONG_MS });
  await sw.waitFor({ timeout: LONG_MS });
  return sw;
}

type Save = { saved: boolean; sent: string };

/** The `daylight` value of a request body, as text, for the detail of a check. */
function daylightIn(raw: string | null): string {
  try {
    return String((JSON.parse(raw ?? "") as { daylight?: unknown }).daylight);
  } catch {
    return "no body";
  }
}

/** Sets the switch to `on` and saves the form with "Sichern"; saved when the server answers the save of the zone with ok. */
async function setDaylight(page: Page, base: string, on: boolean): Promise<Save> {
  const sw = await openZone(page, base);
  if ((await sw.getAttribute("aria-checked")) !== String(on)) {
    await sw.click({ timeout: SHORT_MS });
  }
  const put = page
    .waitForResponse((r) => r.request().method() === "PUT" && /\/light-zones\//.test(r.url()), {
      timeout: LONG_MS,
    })
    .then(
      (r) => r,
      () => null,
    );
  await page
    .locator("button[data-form-bar]", { hasText: /^Sichern$/ })
    .first()
    .click({ timeout: SHORT_MS });
  const res = await put;
  if (res === null) return { saved: false, sent: "no PUT answered" };
  const answer = await res.json().then(
    (b: { daylight?: unknown }) => String(b.daylight),
    () => "no body",
  );
  return {
    saved: res.ok(),
    sent: `PUT daylight ${daylightIn(res.request().postData())} · answer ${answer} (HTTP ${res.status()})`,
  };
}

/** The text where the "Bedarf" count should stand, read when no count shows: the line of "Bedarf", or the start of the main text. */
function seenOf(address: string, main: string): string {
  const flat = main.replace(/\s+/g, " ");
  const at = flat.indexOf("Bedarf");
  const text =
    at < 0
      ? `no "Bedarf" in the main text, which starts "${flat.slice(0, 200)}"`
      : `"${flat.slice(at, at + 60)}"`;
  return `at ${address}: ${text}`;
}

/** The "Bedarf" line of the equipment view, read until two reads a second apart agree; a null count when it never does. */
async function needCount(reader: Page, base: string): Promise<Reading> {
  await reader.goto(`${base}/collection?view=equipment`);
  await settle(reader);
  const until = Date.now() + LONG_MS;
  let last: string | null = null;
  let main = "";
  while (Date.now() < until) {
    const body = await reader.locator("body").innerText();
    main = await reader
      .locator("main")
      .first()
      .innerText()
      .catch(() => body);
    const match = NEED.exec(body);
    const text = match ? match[0] : null;
    if (match && text === last) return { count: Number(match[1]), text: match[0] };
    last = text;
    await reader.waitForTimeout(1_000);
  }
  return { count: null, text: `not read: ${seenOf(reader.url(), main)}` };
}

const shown = (r: Reading | undefined): string => (r ? `"${r.text}"` : "not read");

/** A zone with daylight needs no lamp, so it lowers "Bedarf" (US-LIC-06, q-257). */
function needLowered(on: Reading | undefined, off: Reading | undefined) {
  const onCount = on?.count ?? null;
  const offCount = off?.count ?? null;
  return boolCheck(
    'need: a daylight zone lowers "Bedarf" (no lamp is needed there)',
    onCount !== null && offCount !== null && onCount < offCount,
    `on ${shown(on)} · off ${shown(off)}`,
  );
}

export default defineFlow({
  name: "daylight-zone-no-lamp-need",
  title:
    'Tageslicht reicht: "Bedarf" zählt eine Zone mit Tageslicht nicht mehr (US-LIC-06, q-257, issue 3041)',
  screen: "light-zone-edit",
  run: async (ctx: FlowContext) => {
    const { page, base, check } = ctx;
    await settle(page);
    const state = await ctx.signedIn(ACCOUNT);
    if (!state) {
      check(boolCheck("reader: the account signs in", false, `no sign-in for ${ACCOUNT}`));
      return;
    }
    const writerContext = await ctx.browser.newContext({ locale: "de-DE", storageState: state });
    const readerContext = await ctx.browser.newContext({ locale: "de-DE", storageState: state });
    try {
      const writer = await writerContext.newPage();
      const reader = await readerContext.newPage();
      await oneAtATime(page, LOCK, async () => {
        const startOn =
          (await (await openZone(writer, base)).getAttribute("aria-checked")) === "true";
        const counts = new Map<boolean, Reading>();
        counts.set(startOn, await needCount(reader, base));
        const target = !startOn;
        try {
          const save = await setDaylight(writer, base, target);
          check(
            boolCheck(
              `save: the zone keeps the switch ${target ? "on" : "off"} after "Sichern"`,
              save.saved,
              `${save.sent} · ${save.saved ? "saved" : "not saved"}`,
            ),
          );
          if (save.saved) counts.set(target, await needCount(reader, base));
          check(needLowered(counts.get(true), counts.get(false)));
        } finally {
          const back = await setDaylight(writer, base, startOn).then(
            (s) => s.saved,
            () => false,
          );
          check(
            boolCheck(
              "cleanup: Zone 2 is back in its seed state",
              back,
              `switch ${startOn ? "on" : "off"}`,
            ),
          );
        }
      });
    } finally {
      await readerContext.close();
      await writerContext.close();
    }
  },
});
