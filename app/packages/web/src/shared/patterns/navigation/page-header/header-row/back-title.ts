import { texts } from "@/shared/lib/text-rules/texts";
import table from "./header-row.de.json";

const t = texts(table);
const ARTICLES = t("back.articles").split("|");

/**
 * The visible title of the parent page, read from the name of the way back (SG-HEAD-04): "Zurück zur Sammlung" shows "Sammlung",
 * "Zurück zu den Karten" shows "Karten", "Zurück zu Freunde" shows "Freunde". The accessible name stays the whole label, so the
 * visible text is part of it (WCAG 2.5.3). A label that does not start with "Zurück zu" (a plain "Zurück") names no parent, so
 * the chevron stands alone.
 */
export function parentTitle(label: string): string | null {
  const prefix = t("back.prefix");
  if (!label.startsWith(prefix)) return null;
  // "zur" and "zum" end in one more letter; a space follows the prefix or that letter.
  const rest = label.slice(prefix.length).replace(/^[rm](?= )/, "");
  if (!rest.startsWith(" ")) return null;
  const [first = "", ...others] = rest.trim().split(" ");
  const title = ARTICLES.includes(first) && others.length > 0 ? others.join(" ") : rest;
  return title.trim() === "" ? null : title.trim();
}
