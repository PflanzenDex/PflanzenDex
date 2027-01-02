import type { CareProfileEntry } from "@pflanzendex/core";
import type { Lists } from "../care-profile-sections/care-profile-sections";
import { CARD, NextAction, Quiet } from "../../../specimens/cards/parts/parts";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { texts } from "@/shared/lib/text-rules/texts";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import table from "./kept-profile-card.de.json";

const ui = texts(table);

/**
 * The text keys of each notice: what was merged decides the wording. `merged_target_gone` (US-BES-10) has no target line:
 * the target is not visible to me, so the card names only the Latin name the merge stored.
 */
const WORDING = {
  proposal_merged: { heading: "heading", notice: "notice", next: "nextAction", target: "target" },
  cultivar_merged: {
    heading: "cultivarHeading",
    notice: "cultivarNotice",
    next: "nextAction",
    target: "targetCultivar",
  },
  merged_target_gone: {
    heading: "heading",
    notice: "goneNotice",
    next: "goneNextAction",
    target: null,
  },
} as const;

const nameOf = (list: readonly { id: string; name: string }[], id: string | null) =>
  id === null ? null : (list.find((x) => x.id === id)?.name ?? ui("unknown"));

/**
 * A care profile that stayed on a proposal a reviewer merged (US-BES-10), on a cultivar entry that was merged into another
 * one (US-VAR-03), or whose merge target is gone for me (US-BES-10, issue 3370), P-10: shown read-only with what happened
 * and what to do next, so it neither vanishes nor can be edited on a species that is gone. The entry carries the target
 * species' name (or the stored Latin name when it is gone) and a notice code; the wording is this card's own message table.
 */
export function KeptProfileCard(props: { entry: CareProfileEntry; lists: Lists }) {
  const { entry, lists } = props;
  const { profile: p, notice, mergedInto } = entry;
  const target = mergedInto?.speciesName ?? entry.speciesName;
  const species = namedSpecies(
    (mergedInto ?? entry).speciesLatinName,
    (mergedInto ?? entry).speciesGermanName,
  );
  const rows: [string, string | null][] = [
    [ui("row.growthLocation"), nameOf(lists.locations, p.growthLocation.own)],
    [ui("row.dormancyLocation"), nameOf(lists.locations, p.dormancyLocation.own)],
    [ui("row.lightZone"), nameOf(lists.zones, p.lightZone.own)],
    [
      ui("row.dormancy"),
      p.dormancy.own
        ? ui("range", { from: p.dormancy.own.from, until: p.dormancy.own.until })
        : null,
    ],
    [ui("row.wateringGrowth"), p.wateringGrowthDays.own?.toString() ?? null],
    [ui("row.wateringDormancy"), p.wateringDormancyDays.own?.toString() ?? null],
    [ui("row.ownHints"), p.ownHints.own],
  ];
  const words = WORDING[notice?.code ?? "proposal_merged"];
  return (
    <section className={CARD} aria-labelledby={`profile-${entry.speciesId}`}>
      <Stack dense>
        <h3 id={`profile-${entry.speciesId}`} className="text-base font-semibold">
          {ui(words.heading)}
        </h3>
        {notice && (
          <div className="rounded-lg border border-border p-3">
            <p>{nameInText(ui(words.notice, { name: target }), species)}</p>
            <NextAction>{nameInText(ui(words.next, { name: target }), species)}</NextAction>
          </div>
        )}
        <Columns kind="facts" as="dl">
          {rows.flatMap(([label, value]) =>
            value === null
              ? []
              : [
                  <TextPair key={label}>
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="m-0 break-words">{value}</dd>
                  </TextPair>,
                ],
          )}
        </Columns>
        {mergedInto && words.target && (
          <Quiet>{nameInText(ui(words.target, { name: mergedInto.speciesName }), species)}</Quiet>
        )}
      </Stack>
    </section>
  );
}
