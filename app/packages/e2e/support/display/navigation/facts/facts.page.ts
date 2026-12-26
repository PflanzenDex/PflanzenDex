import type { Page } from "@playwright/test";
import type { BackControl, DialogFacts, PageFacts, Slot } from "./facts.types";

// Browser side of the navigation check (US-QS-32, issue 2748): reads what the keeper sees of the open page, as plain data.
// Only CSS and attributes are read, never roles: a sheet makes the page behind it inert, and its bottom bar must still be read.
// Each read is its own small function in the page: what runs there cannot call a helper of this module, so each holds its own.

/** The bottom bar: its visible slots, and which one holds the page. */
export function slotsOf(page: Page): Promise<Slot[]> {
  return page.evaluate((): Slot[] => {
    const shown = (el: Element): boolean =>
      el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
    const nameOf = (el: Element): string =>
      (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ");
    const bar = document.querySelector("nav[data-bottom-bar]");
    return Array.from(bar?.querySelectorAll("a, button") ?? [])
      .filter(shown)
      .map((el) => ({
        name: nameOf(el),
        tag: el.tagName === "A" ? ("A" as const) : ("BUTTON" as const),
        // The pill of the selected slot carries the accent fill: "Mehr" has no aria-current, so its pill says it holds the page.
        current:
          el.getAttribute("aria-current") === "page" ||
          (el.tagName === "BUTTON" &&
            el.querySelector("span.rounded-full")?.classList.contains("bg-accent") === true),
      }));
  });
}

/** The h1 of the page (not a dialog's, not a route's fallback) and its back chevron. */
export function headerOf(
  page: Page,
): Promise<{ heading: string | null; back: BackControl | null }> {
  return page.evaluate(() => {
    const shown = (el: Element): boolean =>
      el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
    const clean = (text: string | null): string => (text ?? "").trim().replace(/\s+/g, " ");
    const behind = (el: Element): boolean =>
      el.closest("[role=dialog], [role=alertdialog]") === null;
    const h1 = Array.from(document.querySelectorAll("h1")).find(
      (h) => shown(h) && behind(h) && !h.hasAttribute("data-route-fallback"),
    );
    const chevron = Array.from(
      document.querySelectorAll(
        "[data-page-header] a[aria-label^='Zurück'], [data-page-header] button[aria-label^='Zurück']",
      ),
    ).find((el) => shown(el) && behind(el));
    return {
      heading: h1 ? clean(h1.textContent) : null,
      back: chevron
        ? {
            label: clean(chevron.getAttribute("aria-label")),
            href: chevron.tagName === "A" ? chevron.getAttribute("href") : null,
          }
        : null,
    };
  });
}

/** The open dialogs and sheets: title, buttons, the buttons of the bar, the ways back, and how much text they hold. */
export function dialogsOf(page: Page): Promise<DialogFacts[]> {
  return page.evaluate((): DialogFacts[] => {
    const shown = (el: Element): boolean =>
      el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
    const clean = (text: string | null | undefined): string =>
      (text ?? "").trim().replace(/\s+/g, " ");
    const nameOf = (el: Element): string => clean(el.getAttribute("aria-label") ?? el.textContent);
    return Array.from(document.querySelectorAll("[role=dialog], [role=alertdialog]"))
      .filter(shown)
      .map((d) => {
        const titleId = d.getAttribute("aria-labelledby");
        const title = clean(
          (titleId ? document.getElementById(titleId)?.textContent : null) ??
            d.getAttribute("aria-label"),
        );
        const buttons = Array.from(d.querySelectorAll("button")).filter(shown);
        const names = buttons.map(nameOf);
        const back = Array.from(
          d.querySelectorAll("a[aria-label^='Zurück'], button[aria-label^='Zurück']"),
        )
          .filter(shown)
          .map(nameOf);
        const rest = names.reduce(
          (text, name) => text.replace(name, ""),
          clean(d.textContent).replace(title, ""),
        );
        return {
          role: d.getAttribute("role") ?? "dialog",
          title,
          buttons: names,
          back,
          // The confirming action of a layer is the trailing cell of its top bar (DS-62), a form's "Abbrechen" is a form bar;
          // the close control of a layer without a form sits in the leading cell and is no confirming verb.
          bar: buttons
            .filter((b) =>
              b.closest("[data-form-bar], [data-sheet-pinned], [data-top-bar-trailing]"),
            )
            .map(nameOf),
          body: clean(rest).length,
        };
      });
  });
}

/** The text of the page behind the dialogs (its lines, rows and notices) and how many controls it holds. */
function bodyOf(page: Page): Promise<{ text: string; controls: number }> {
  return page.evaluate(() => {
    const shown = (el: Element): boolean =>
      el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
    const behind = (el: Element): boolean =>
      el.closest("[role=dialog], [role=alertdialog]") === null;
    // A page can have no body (the Keycloak registration page), so the root is the last place to look.
    const main = document.querySelector("main") ?? document.body ?? document.documentElement;
    const lines = Array.from(main.querySelectorAll("p, li, h2, h3, [role=status], [role=alert]"))
      .filter((el) => shown(el) && behind(el))
      .map((el) => el.textContent ?? "")
      .join(" ");
    const controls = Array.from(main.querySelectorAll("a[href], button")).filter(
      (el) => shown(el) && behind(el),
    ).length;
    return { text: lines.trim().replace(/\s+/g, " ").slice(0, 400), controls };
  });
}

/** The notice of the frame to an address that names no layer (an empty state with its reason, or the lock line). */
function noticeOf(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-sheet-notice]")).some(
      (el) =>
        el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 1,
    ),
  );
}

/** The page as the keeper sees it now: the bottom bar, the heading, the back chevron, the open dialogs and the text. */
export async function pageFacts(page: Page): Promise<PageFacts> {
  const [slots, header, dialogs, body, notice] = await Promise.all([
    slotsOf(page),
    headerOf(page),
    dialogsOf(page),
    bodyOf(page),
    noticeOf(page),
  ]);
  const url = new URL(page.url());
  return { address: url.pathname + url.search, slots, dialogs, notice, ...header, ...body };
}
