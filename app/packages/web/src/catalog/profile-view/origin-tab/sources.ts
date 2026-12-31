import { isOperatorSourceNote, type FieldSource } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import type { SpeciesView } from "../../species-api";
import table from "../profile-view.de.json";

const t = texts(table);

const NAMES: Record<FieldSource["source"], string> = {
  gbif: t("source.gbif"),
  wikidata: t("source.wikidata"),
  wikipedia: t("source.wikipedia"),
  patent: t("source.patent"),
  register: t("source.register"),
  garden: t("source.garden"),
  university: t("source.university"),
  society: t("source.society"),
  shop: t("source.shop"),
};

/** Wikipedia text is under CC BY-SA, so the credit of its story names the license (FR-POK-07). */
const FROM_WIKIPEDIA: Record<FieldSource["source"], boolean> = {
  gbif: false,
  wikidata: false,
  wikipedia: true,
  patent: false,
  register: false,
  garden: false,
  university: false,
  society: false,
  shop: false,
};

/** One source of the species: its name and, where it has a web address, the link. */
export type SourceLine = { readonly name: string; readonly href: string | null };

export type Story = {
  readonly text: string | null;
  /** False for a story of a source that is not German: the page leaves it out (Q-141). */
  readonly shown: boolean;
  readonly credit: SourceLine | null;
  /** The story comes from Wikipedia: its credit names the license (FR-POK-07). */
  readonly wikipedia: boolean;
};

/**
 * Only a plain http(s) address is a link; user name and password in the address are dropped, so they never reach the page
 * (P-05).
 */
function webAddress(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.username = "";
    url.password = "";
    return url;
  } catch {
    return null;
  }
}

/**
 * A source kind this page has no name for (a kind that a newer or older app version sends, US-VAR-01) is named by the host
 * of its link; without a link it is "Andere Quelle", never the raw kind.
 */
const providerLine = (source: FieldSource): SourceLine => {
  const url = webAddress(source.link);
  const known = Object.hasOwn(NAMES, source.source) ? NAMES[source.source] : undefined;
  return { name: known ?? url?.hostname ?? t("source.other"), href: url?.href ?? null };
};

/** The story is German only; one that was entered in the app has no source and is shown (US-POK-09, Q-141). */
export function storyOf(species: SpeciesView): Story {
  const story = species.botanicalStory ?? null;
  const source = species.fieldSources?.find((s) => s.field === "botanical_story");
  if (story === null || source === undefined)
    return { text: story, shown: true, credit: null, wikipedia: false };
  const german = webAddress(source.link)?.host.startsWith("de.") === true;
  return {
    text: story,
    shown: german,
    credit: german ? providerLine(source) : null,
    wikipedia: FROM_WIKIPEDIA[source.source],
  };
}

/** The species' own source: a web address is a linked line, a note of the system for the operator is never printed (Q-94). */
function ownLines(source: string | null): SourceLine[] {
  if (!source || isOperatorSourceNote(source)) return [];
  const url = webAddress(source);
  return [url ? { name: url.hostname, href: url.href } : { name: source, href: null }];
}

/** One line per source under the facts; the source that the story credits is not repeated (Q-94). */
export function sourceLines(species: SpeciesView, credit: SourceLine | null): SourceLine[] {
  const seen = new Set<string>(credit ? [credit.href ?? credit.name] : []);
  const all = [...(species.fieldSources ?? []).map(providerLine), ...ownLines(species.source)];
  return all.filter((line) => {
    const key = line.href ?? line.name;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
