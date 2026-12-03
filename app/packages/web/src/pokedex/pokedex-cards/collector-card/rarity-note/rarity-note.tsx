import type { ReactNode } from "react";
import type { AppRarity, CollectorCard as Card } from "@pflanzendex/core";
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

/** One line of the card; `unknown` lines fold on a short screen (US-QS-24, issue 1154). */
export type CardLine = { key: string; node: ReactNode; unknown: boolean };

/**
 * Rarity in nature (US-POK-13): IUCN category and GBIF occurrence count, each labelled "in der Natur"; their source and
 * retrieval date are in the sources row at the foot of the card (US-QS-32); unknown says "unbekannt" (P-08). Information
 * only: no sorting, badge or reward, and the note on a threatened species neither blocks nor promotes anything.
 */
export function rarityLines(rarity: Rarity): CardLine[] {
  const { iucn, occurrences, threatened } = rarity;
  const lines: CardLine[] = [
    iucn === null
      ? {
          key: "iucn",
          unknown: true,
          node: <span className="text-sm">{ui("rarity.iucnUnknown")}</span>,
        }
      : {
          key: "iucn",
          unknown: false,
          node: (
            <span className="text-sm">
              {ui("rarity.iucn", { category: CATEGORY_TEXT[iucn.category], code: iucn.category })}
            </span>
          ),
        },
    occurrences === null
      ? {
          key: "occurrences",
          unknown: true,
          node: <span className="text-sm">{ui("rarity.occurrencesUnknown")}</span>,
        }
      : {
          key: "occurrences",
          unknown: false,
          node: (
            <span className="text-sm">
              {ui("rarity.occurrences", { count: occurrences.count.toLocaleString("de-DE") })}
            </span>
          ),
        },
  ];
  if (threatened)
    lines.push({
      key: "threatened",
      unknown: false,
      node: <span className="text-sm text-muted-foreground">{ui("rarity.threatened")}</span>,
    });
  return lines;
}

/** "40 %", but never "0 %" for a species somebody owns and never "100 %" while one account lacks it. */
function percentText(r: AppRarity): string {
  if (r.owners > 0 && r.percent === 0) return ui("rarity.percent.less");
  if (r.owners < r.participants && r.percent === 100) return ui("rarity.percent.more");
  return `${r.percent} %`;
}

/**
 * Rarity in PflanzenDex (US-POK-14): the share of the participating accounts that own the species, always with its
 * basis; unknown without participants (P-08). Information only, labelled "in PflanzenDex", never merged with the
 * rarity in nature.
 */
export function appRarityLine(r: AppRarity | null): CardLine {
  if (r === null)
    return {
      key: "app",
      unknown: true,
      node: <span className="text-sm">{ui("rarity.app.unknown")}</span>,
    };
  const accounts = ui(r.participants === 1 ? "rarity.accounts.one" : "rarity.accounts.other");
  return {
    key: "app",
    unknown: false,
    node: (
      <span className="text-sm">
        {ui("rarity.app", {
          percent: percentText(r),
          owners: r.owners,
          participants: r.participants,
          accounts,
        })}
      </span>
    ),
  };
}
