import type { ReactNode } from "react";
import { Star } from "lucide-react";
import { Badge } from "@/shared/ui/badge";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./card-facts.de.json";

const t = texts(table);

/**
 * Difficulty as three lucide stars, filled up to the level, with a text alternative every screen reader exposes
 * (US-QS-14, WCAG 1.1.1, SG-ICON-01): the stars are hidden from assistive technology, the visually hidden `label` is read
 * instead of an aria-label on a plain element. Each star is 1 em, so it grows with the text of its chip or row.
 */
export function DifficultyStars(props: { level: number; label: string }) {
  return (
    <>
      <span aria-hidden="true" className="inline-flex align-[-0.125em]">
        {[1, 2, 3].map((n) => (
          <Star key={n} className="size-[1em]" fill={n <= props.level ? "currentColor" : "none"} />
        ))}
      </span>
      <span className="sr-only">{props.label}</span>
    </>
  );
}

/** One fact as a chip: it wraps inside the card at large text instead of widening it (SG-TYPE-04). */
export function Fact(props: { children: ReactNode }) {
  return (
    <li className="min-w-0 max-w-full">
      <Badge variant="outline" className="max-w-full whitespace-normal">
        {props.children}
      </Badge>
    </li>
  );
}

/** The facts of a card front as a row of chips that wraps; a card shows at most two (US-QS-32). */
export function FactList(props: { children: ReactNode }) {
  return <ul className="m-0 flex min-w-0 list-none flex-wrap gap-2 p-0">{props.children}</ul>;
}

/** The word of each level of 1 to 3, the words Leicht, Mittel, Schwierig. */
const WORD = { 1: "difficultyEasy", 2: "difficultyMedium", 3: "difficultyHard" } as const;

/**
 * The stars and "Mittel" for a level of 1 to 3: the stars, their text alternative and the word every keeper sees.
 */
export function Difficulty({ level }: { level: number }) {
  const word = t(WORD[level as 1 | 2 | 3]);
  const label = t("difficultyLabel", { level });
  return (
    <>
      <DifficultyStars level={level} label={label} />
      <span>{word}</span>
    </>
  );
}

/**
 * The two facts of a card front, the ones that decide the swipe (US-QS-32): the light zone
 * as "Lichtzone N", then the difficulty as its stars and "Mittel". "Lichtzone N" is the form of a card, where no label stands beside
 * the value; elsewhere a zone reads "Zone <n>" (SG-FMT-04). An unknown value says "unbekannt" and never shows a star or a
 * number (P-08). Where both are unknown, one chip names both: two long chips take two rows on a phone of 360 px, and a card of
 * a swipe deck has no room for them (US-ENT-01, issue 3316).
 */
export function CardFacts(props: { lightZone: number | null; difficulty: number | null }) {
  const { lightZone, difficulty } = props;
  if (lightZone === null && difficulty === null)
    return (
      <FactList>
        <Fact>{t("bothUnknown")}</Fact>
      </FactList>
    );
  return (
    <FactList>
      <Fact>{lightZone === null ? t("zoneUnknown") : t("zone", { zone: lightZone })}</Fact>
      <Fact>
        {difficulty === null ? t("difficultyUnknown") : <Difficulty level={difficulty} />}
      </Fact>
    </FactList>
  );
}
