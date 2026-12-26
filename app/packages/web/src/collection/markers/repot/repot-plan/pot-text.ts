import type { PlanPot } from "@pflanzendex/core";
import { withUnit } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../repot.de.json";

const t = texts(table);

/** The size of a pot: "12 cm", or "Größe unbekannt" while the diameter is unknown (P-08). */
export const potSizeText = (pot: PlanPot): string =>
  pot.diameterCm === null ? t("pot.sizeUnknown") : withUnit(pot.diameterCm, "cm");

const squeeze = (text: string): string => text.replace(/\s/gu, "").toLowerCase();

/**
 * Whether the name of the pot already ends with its size ("Terrakotta 24 cm", 24 cm): the size is then not told a second time
 * (issue 1967, F-0196, Q14). The size stands on a word boundary: "Topf 124 cm" does not end with 24 cm, and "Topf 12,5 cm"
 * not with 5 cm. A pot of unknown size never does.
 */
export const nameHasSize = (pot: PlanPot): boolean => {
  if (pot.diameterCm === null) return false;
  const name = squeeze(pot.name);
  const size = squeeze(withUnit(pot.diameterCm, "cm"));
  if (!name.endsWith(size)) return false;
  const before = name.at(name.length - size.length - 1);
  return before === undefined || !/[\d.,]/u.test(before);
};

/** A free pot in a list or a choice: "Name · 12 cm" (US-BES-19), the name alone where it holds the size. */
export const potItemText = (pot: PlanPot): string =>
  nameHasSize(pot) ? pot.name : t("pot.item", { name: pot.name, size: potSizeText(pot) });

/** The recorded pot as the value of the row "Topf" of "Überblick": the label says what it is, so name and size stand alone. */
export const potFactText = (pot: PlanPot): string =>
  nameHasSize(pot) ? pot.name : t("pot.fact", { name: pot.name, size: potSizeText(pot) });

/** The recorded pot in the choice: with "(bisheriger Topf)", and the size unless the name holds it. */
export const potCurrentItemText = (pot: PlanPot): string =>
  nameHasSize(pot)
    ? t("pot.itemCurrentNameOnly", { name: pot.name })
    : t("pot.itemCurrent", { name: pot.name, size: potSizeText(pot) });
