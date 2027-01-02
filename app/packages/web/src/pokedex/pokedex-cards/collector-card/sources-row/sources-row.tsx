import { useId } from "react";
import type { CollectorCard as Card } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../collector-card.de.json";
import { OutsideLinkText } from "@/shared/patterns/elements/outside-link-text/outside-link-text";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const t = texts(table);

/** One source of the card: its name, where it leads (`null` = no usable link) and the note after it. */
type Source = { key: string; name: string; url: string | null; note: string | null };

// "2026-10-16T10:00:00.000Z" becomes "16.10.2026": the day of the retrieval, not a calendar date of the keeper.
const day = (iso: string) => iso.slice(0, 10).split("-").reverse().join(".");

/** A source is a link only for https; anything else stays plain text (P-08: the value still names its source). */
const link = (url: string | null): string | null =>
  url !== null && url.startsWith("https://") ? url : null;

/** The species page of GBIF for a species key; no key (or a key that is no positive whole number) gives no address. */
const gbifPage = (key: number | null): string | null =>
  key !== null && Number.isSafeInteger(key) && key > 0
    ? `https://www.gbif.org/species/${key}`
    : null;

/**
 * GBIF stands behind the rarity in nature (US-POK-13). The IUCN category and the occurrence count are two answers of one
 * source, so the card names it once. The date is the older of the two retrievals, so it never claims fresher data than a
 * number on the card has. The link is the species page of GBIF, built from the species key that the card data carries
 * (the key of the exact match of the catalog build). Without a key the source stays plain text with its date: the address
 * of the interface answer is no page for a keeper, and a key is never guessed (P-08, P-10).
 */
function gbif(rarity: Card["natureRarity"]): Source | null {
  const rows = [rarity.iucn, rarity.occurrences].flatMap((r) => (r === null ? [] : [r]));
  const oldest = rows.map((r) => r.retrievedAt).sort()[0];
  if (oldest === undefined) return null;
  return {
    key: "gbif",
    name: t("sources.gbif"),
    url: gbifPage(rarity.gbifKey),
    note: t("sources.retrieved", { date: day(oldest) }),
  };
}

/** The species page of the GBIF Backbone, the dataset of the genus and species count (US-BES-12, E-25). */
const GBIF_BACKBONE_PAGE = "https://www.gbif.org/dataset/d7dddbf4-2cf0-4f39-9b2a-bb099caae36c";

/**
 * The GBIF Backbone stands behind the genus and its species count (US-BES-12, E-25; CC BY 4.0). The card names it only when
 * a count is known (P-08): without the count the genus line has no source, so the row shows none for it.
 */
function backbone(c: Card): Source | null {
  if (c.genusSpeciesCount === null) return null;
  return {
    key: "gbif-backbone",
    name: t("sources.gbifBackbone"),
    url: GBIF_BACKBONE_PAGE,
    note: null,
  };
}

/** Wikipedia stands behind the text of the card (the picture has its credit under it, SG-PHOTO-03). */
function wikipedia(c: Card): Source | null {
  if (c.summary === null) return null;
  const url = link(c.sourceUrl);
  return {
    key: "wikipedia",
    name: t("sources.wikipedia"),
    url,
    note: url === null ? t("sources.noLink") : null,
  };
}

/**
 * The link to a source site (US-POK-03, SG-PHOTO-04): it opens the site in a new tab, with the lucide external-link icon after
 * its last word. The caller sets the size of the target. The picture credit (`PictureSource`) uses it too, and the app hands
 * it to the sources of the variegation warnings (`SourceLinkContext`, US-VAR-08), so the links of the sources live in this
 * one file (sheet register, FX-41, F-0045).
 */
export function SourceLink(props: { href: string; name: string; className: string }) {
  return (
    <a href={props.href} target="_blank" rel="noopener noreferrer" className={props.className}>
      <OutsideLinkText text={props.name} />
    </a>
  );
}

/**
 * The sources of a collector card, the section "Quellen" of the sheet that "Mehr" opens (US-QS-15, US-QS-32, F-0135,
 * SG-TOUCH-01): its heading, and under it each source once, in secondary text. The row of links and each link are at least
 * 44 px high (`min-h-11`), the link has the lucide external-link icon after its last word, so the icon wraps with the text at
 * large text size. The sources are separated by space, not by a dot: a dot would hang at the end of a line or stand alone once
 * the row wraps. The facts carry no links. Without a source nothing is shown (P-08).
 */
export function SourcesRow({ card }: { card: Card }) {
  const titleId = useId();
  const sources = [gbif(card.natureRarity), backbone(card), wikipedia(card)].flatMap((s) =>
    s === null ? [] : [s],
  );
  if (sources.length === 0) return null;
  return (
    <div role="group" aria-labelledby={titleId} className="min-w-0 text-sm text-muted-foreground">
      <TextPair>
        <h3 id={titleId} className="m-0 text-base font-semibold text-foreground">
          {t("sources.title")}
        </h3>
        <div className="flex min-h-11 min-w-0 items-center">
          <MetaLine>
            {sources.map((s) => (
              <MetaLine key={s.key} as="span">
                {s.url === null ? (
                  <span className="inline-flex min-h-11 items-center">{s.name}</span>
                ) : (
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 min-w-11 items-center underline"
                  >
                    <OutsideLinkText text={s.name} />
                  </a>
                )}
                {s.note !== null && <span>{s.note}</span>}
              </MetaLine>
            ))}
          </MetaLine>
        </div>
      </TextPair>
    </div>
  );
}
