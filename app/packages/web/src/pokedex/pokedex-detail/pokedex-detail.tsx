import type { CaughtSpecies } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { germanNameOf } from "@/shared/species-name/species-name";
import { Chips, catchText, countText } from "../pokedex-cards/pokedex-cards";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/**
 * A source is a link only if it is a plain http(s) address; anything else is shown as text, never as a link. User name
 * and password in the address are dropped, so they never reach the page (P-05).
 */
function webAddress(source: string): URL | null {
  try {
    const url = new URL(source);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.username = "";
    url.password = "";
    return url;
  } catch {
    return null;
  }
}

function Source(props: { source: string | null }) {
  if (props.source === null) return <p>{ui("detail.source.unknown")}</p>;
  const url = webAddress(props.source);
  if (url === null) return <p>{ui("detail.source.text", { source: props.source })}</p>;
  return (
    <p>
      <a
        href={url.href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[44px] items-center text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {ui("detail.source.open", { host: url.hostname })}
      </a>
    </p>
  );
}

const family = (c: CaughtSpecies) =>
  c.familyLatin === null
    ? ui("detail.unknown")
    : c.familyGerman === null
      ? c.familyLatin
      : `${c.familyGerman} (${c.familyLatin})`;

/**
 * The details of one caught species (US-POK-09), the content of its layer (US-QS-22): "Schließen" and Escape belong to
 * the layer. Image and short text come with the taxonomy build (US-POK-03): until then they are shown as unknown,
 * nothing is invented (P-08).
 */
export function SpeciesDetail(props: { species: CaughtSpecies }) {
  const { species: c } = props;
  return (
    <section
      className="grid min-w-0 gap-2 break-words [&_p]:m-0"
      aria-label={ui("detail.label", { species: c.species })}
    >
      <div className="grid min-h-24 place-items-center rounded-xl border border-dashed border-border bg-card text-muted-foreground">
        {ui("detail.noImage")}
      </div>
      {/* The sheet title is the German name, or the scientific name when there is none: the body names the species only once more, in italics (US-QS-32). */}
      {germanNameOf(c.species, c.germanName) !== null && (
        <p className="text-sm text-muted-foreground">
          <i>{c.species}</i>
        </p>
      )}
      <p>{ui("detail.summary")}</p>
      <p>{ui("detail.genus", { genus: c.genus })}</p>
      <p>{ui("detail.family", { family: family(c) })}</p>
      <p>{ui("detail.status")}</p>
      <p>{countText(c.specimenCount)}</p>
      <p className="text-sm">{catchText(c.caughtDate)}</p>
      <Chips chips={c.chips} />
      <Source source={c.source} />
    </section>
  );
}

/** The one filled action of the species layer: it stays in place under the scrolling details (US-QS-15, `primaryAction`). */
export function SpeciesProfileAction(props: { speciesId: string; onOpen: (id: string) => void }) {
  return (
    <Button type="button" onClick={() => props.onOpen(props.speciesId)}>
      {ui("detail.profile")}
    </Button>
  );
}
