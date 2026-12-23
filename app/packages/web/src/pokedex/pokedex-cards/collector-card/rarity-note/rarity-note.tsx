import type { ReactNode } from "react";
import type { AppRarity, CollectorCard as Card } from "@pflanzendex/core";
import { numberText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../collector-card.de.json";

const ui = texts(table);

type Rarity = Card["natureRarity"];

const CATEGORY_TEXT = {
  LC: ui("rarity.category.lc"),
  NT: ui("rarity.category.nt"),
  VU: ui("rarity.category.vu"),
  EN: ui("rarity.category.en"),
  CR: ui("rarity.category.cr"),
  EW: ui("rarity.category.ew"),
  EX: ui("rarity.category.ex"),
  DD: ui("rarity.category.dd"),
} as const;

/** One label and value row of the facts of a card; a `null` value is unknown and reads "unbekannt" (P-08). */
export type CardFact = { key: string; label: string; value: ReactNode | null };

/**
 * Rarity in nature (US-POK-13): IUCN category and GBIF occurrence count, each with "in der Natur" in its label; their source
 * and retrieval date are in the sources row at the foot of the page (US-QS-32). Information only: no sorting, badge or
 * reward.
 */
export function rarityFacts({ iucn, occurrences }: Rarity): CardFact[] {
  return [
    {
      key: "iucn",
      label: ui("rarity.iucnLabel"),
      value:
        iucn === null
          ? null
          : ui("rarity.iucn", { category: CATEGORY_TEXT[iucn.category], code: iucn.category }),
    },
    {
      key: "occurrences",
      label: ui("rarity.occurrencesLabel"),
      value: occurrences === null ? null : numberText(occurrences.count),
    },
  ];
}

/** The note on a species that is threatened in the wild: it informs, and neither blocks nor promotes anything (US-POK-13). */
export function ThreatenedNote({ rarity }: { rarity: Rarity }) {
  if (!rarity.threatened) return null;
  return <p className="m-0 text-sm text-muted-foreground">{ui("rarity.threatened")}</p>;
}

/** "40 %", but never "0 %" for a species somebody owns and never "100 %" while one account lacks it. */
function percentText(r: AppRarity): string {
  if (r.owners > 0 && r.percent === 0) return ui("rarity.percent.less");
  if (r.owners < r.participants && r.percent === 100) return ui("rarity.percent.more");
  return ui("rarity.percent.value", { percent: r.percent });
}

/**
 * Rarity in PflanzenDex (US-POK-14): the share of the participating accounts that own the species, always with its
 * basis; unknown without participants (P-08). Information only, labelled "in PflanzenDex", never merged with the
 * rarity in nature.
 */
export function appRarityFact(r: AppRarity | null): CardFact {
  const fact = { key: "app", label: ui("rarity.appLabel") };
  if (r === null) return { ...fact, value: null };
  const accounts = ui(r.participants === 1 ? "rarity.accounts.one" : "rarity.accounts.other");
  return {
    ...fact,
    value: ui("rarity.app", {
      percent: percentText(r),
      owners: numberText(r.owners),
      participants: numberText(r.participants),
      accounts,
    }),
  };
}
