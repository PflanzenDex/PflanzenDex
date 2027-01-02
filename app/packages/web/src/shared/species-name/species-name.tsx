import { Fragment, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";

/**
 * The name of a species in every row, sheet and card (US-QS-32, SG-TYPE-06, SG-TYPE-08). With a German name the German
 * name is the title, upright, and the scientific name stands in italics on the meta line before any further meta. Without
 * one the scientific name is the single title, in italics. A "German" name equal to the scientific name is no German
 * name (F-0067), and no name is invented where the catalog has none (P-08).
 *
 * A German name breaks at German syllables when one word is wider than its column (`hyphens-auto`, `lang="de"` on the
 * document, issue 2366). A scientific name is Latin: it never hyphenates (`hyphens-manual`, a break only at a soft hyphen;
 * `break-words` stays the last resort).
 */

/** A scientific name never hyphenates, also inside a title that does (issue 2366). */
export const SCIENTIFIC = "hyphens-manual";

/** The German name where the catalog has one; `null` for a missing, empty or scientific one. */
export function germanNameOf(scientific: string, german: string | null): string | null {
  return german && german !== scientific ? german : null;
}

/**
 * A species name in running text, a form label or a button (issues 2175, 2802): "German (*scientific*)", or the scientific
 * name alone in italics (SG-TYPE-06, SG-TYPE-08). Rows and titles use `SpeciesName` or `speciesLines` instead.
 */
export function SpeciesNameInline(props: { scientific: string; german: string | null }) {
  const german = germanNameOf(props.scientific, props.german);
  const latin = <i className={SCIENTIFIC}>{props.scientific}</i>;
  if (german === null) return latin;
  return (
    <>
      {german} ({latin})
    </>
  );
}

/** The two names of a species a sentence may carry. */
export interface NamedSpecies {
  scientific: string;
  german: string | null;
}

/** The names of a species as `NamedSpecies`; `undefined` where no scientific name is known (P-08). */
export function namedSpecies(
  scientific: string | null | undefined,
  german: string | null | undefined,
): NamedSpecies | undefined {
  return scientific ? { scientific, german: german ?? null } : undefined;
}

/** The name as a sentence writes it: "German (scientific)", or the scientific name alone (SG-TYPE-08). */
export function writtenName(name: NamedSpecies): string {
  const german = germanNameOf(name.scientific, name.german);
  return german === null ? name.scientific : `${german} (${name.scientific})`;
}

/**
 * The text cut at each of the `words` (none empty), the words kept: a word stands at every odd place. Where two start at the
 * same spot, the one that stands first in `words` is taken.
 */
function splitAt(text: string, words: readonly string[]): string[] {
  const parts: string[] = [];
  let rest = text;
  for (;;) {
    let at = -1;
    let found = "";
    for (const word of words) {
      const i = rest.indexOf(word);
      if (i >= 0 && (at < 0 || i < at)) [at, found] = [i, word];
    }
    if (at < 0) return [...parts, rest];
    parts.push(rest.slice(0, at), found);
    rest = rest.slice(at + found.length);
  }
}

/**
 * A sentence from a table or from the server that carries species names as "German (scientific)" or as the scientific name
 * alone (a hint, a notice). The words stay; each name in it is set as `SpeciesNameInline` sets it (SG-TYPE-06, issue 2175).
 */
export function nameInText(
  text: string,
  names: NamedSpecies | readonly NamedSpecies[] | undefined,
): ReactNode {
  const byWritten = new Map([names ?? []].flat().map((n) => [writtenName(n), n]));
  // A name with no letters stands nowhere; cutting a text at an empty word would never end.
  byWritten.delete("");
  if (byWritten.size === 0) return text;
  // The longer name first, so a name that contains another one is found as a whole.
  const written = [...byWritten.keys()].sort((a, b) => b.length - a.length);
  return splitAt(text, written).map((part, i) => {
    const name = i % 2 === 1 ? byWritten.get(part) : undefined;
    return (
      <Fragment key={i}>
        {name ? <SpeciesNameInline scientific={name.scientific} german={name.german} /> : part}
      </Fragment>
    );
  });
}

export interface SpeciesNameProps {
  /** The scientific name: italic wherever it stands (SG-TYPE-06). */
  scientific: string;
  /** The German name, or `null` where the catalog has none (P-08). It is never italic. */
  german: string | null;
  /** Further meta after the scientific name on the meta line, e.g. the catch date. */
  meta?: ReactNode;
  /** Text before the title, e.g. the place in a list ("1. "). */
  lead?: string;
  /** The element of the title: a heading of the card or the page (SG-HEAD-03), a span otherwise. */
  as?: "h2" | "h3";
  /** The id of the title, where a section is labelled by it. */
  id?: string;
  /** Classes of the title, added to its semibold weight. */
  titleClassName?: string;
  /** Tooltip of the title, e.g. the full German name (US-POK-01); none when `null`. */
  tooltip?: string | null;
}

/** The name of a species as a title and a meta line; the caller lays both out in its own grid or flow. */
export function SpeciesName(props: SpeciesNameProps) {
  const { scientific, lead, as, id, titleClassName, tooltip, meta } = props;
  const german = germanNameOf(scientific, props.german);
  const Title = as ?? "span";
  const hasMeta = meta !== undefined && meta !== null && meta !== false && meta !== "";
  return (
    <>
      <Title
        id={id}
        className={cn("hyphens-auto break-words font-semibold", titleClassName)}
        title={tooltip ?? undefined}
      >
        {lead}
        {german ?? <i className={SCIENTIFIC}>{scientific}</i>}
      </Title>
      {/* A space between title and meta line: every caller lays both out in a grid or flex box, where it renders nothing,
          but the computed text of a labelled row reads "Bogenhanf Dracaena …", not "BogenhanfDracaena …" (axe
          label-content-name-mismatch, WCAG 2.5.3). */}
      {german !== null || hasMeta ? " " : null}
      {german !== null || hasMeta ? (
        <span className="break-words text-sm font-normal text-muted-foreground">
          {/* The line breaks between its " · " parts and not inside one (`metaParts`, SG-TYPE-05, issue 2640). */}
          {metaParts(
            <>
              {german !== null ? <i className={SCIENTIFIC}>{scientific}</i> : null}
              {german !== null && hasMeta ? " · " : null}
              {hasMeta ? meta : null}
            </>,
          )}
        </span>
      ) : null}
    </>
  );
}

/**
 * The scientific name on a line of its own below a page title that is the German name (SG-TYPE-08, issue 2175): a profile,
 * the page of a card. Nothing where the title is the scientific name already, or where the catalog has none. `className`
 * is for a swipe card, where a long name ends with "…" when the page would else scroll.
 */
export function ScientificLine(props: {
  scientific: string | null;
  german: string | null;
  className?: string;
}) {
  const { scientific, german } = props;
  if (scientific === null || germanNameOf(scientific, german) === null) return null;
  return <p className={cn("m-0 text-sm italic", SCIENTIFIC, props.className)}>{scientific}</p>;
}

/**
 * A plant's name as a title or a value (SG-TYPE-06, SG-TYPE-08, issue 2175): italic where it begins with the scientific name
 * of its species, which is the name of a plant of a species without a German name (DM-BES-03). Its marker stays upright.
 */
export function plantNameText(name: string, scientific: string | null | undefined): ReactNode {
  if (!scientific || (name !== scientific && !name.startsWith(`${scientific} – `))) return name;
  return (
    <>
      <i className={SCIENTIFIC}>{scientific}</i>
      {name.slice(scientific.length)}
    </>
  );
}
