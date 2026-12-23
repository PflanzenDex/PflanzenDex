import type { Distribution } from "@pflanzendex/core";
import { NextAction } from "../../specimens/cards/parts/parts";
import { LightNeedAction } from "@/light";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import {
  ADD_PLANT_ADDRESS,
  UNCOUNTED_LIST,
  plantLocationAddress,
  zoneListAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { MoreHelp } from "@/shared/ui/more-help";
import { ApartRows, ZoneRows } from "./zone-rows/zone-rows";
import table from "./distribution-view.de.json";

const t = texts(table);

/** The next step of an unknown light need: a button of full size, the care profile opens at its zone choice (US-QS-32, SG-TOUCH-01). */
function LightNeedStep({ species }: { species: { speciesId: string; speciesName: string } }) {
  return (
    <div className="flex">
      <LightNeedAction
        speciesId={species.speciesId}
        speciesName={species.speciesName}
        tab="collection"
        replace
      />
    </div>
  );
}

/**
 * No plant stands in a zone yet, so there is nothing to compare and no zone row to draw (SG-LIST-05). The text fits the
 * account (SG-STATE-01, owner answer Q12, F-0132): plants without a zone get the step that gives them one (the plant itself
 * when it is one, the list of the plants that are not counted when there are several), an account without any plant gets
 * "Pflanze anlegen", and an account with cuttings only keeps the line of the core. The action replaces the entry of the
 * sheet, so Back lands on the plants (SG-NAV-05).
 */
function NothingCounted({ distribution }: { distribution: Distribution }) {
  const { zoneUnknown, cuttingLight } = distribution.notCounted;
  const unknown = distribution.uncounted.filter((p) => p.reason === "zoneUnknown");
  const only = unknown.length === 1 ? unknown[0] : undefined;
  if (zoneUnknown > 0)
    return (
      <EmptySection
        text={t(zoneUnknown === 1 ? "empty.zone.one" : "empty.zone.other", { count: zoneUnknown })}
        action={{
          label: t("empty.locate"),
          to: only ? plantLocationAddress(only.id) : zoneListAddress(UNCOUNTED_LIST),
          replace: true,
        }}
      />
    );
  if (cuttingLight > 0) return <p>{distribution.hint.text}</p>;
  return (
    <EmptySection
      text={t("empty.none")}
      action={{ label: t("empty.add"), to: ADD_PLANT_ADDRESS }}
    />
  );
}

/**
 * Where there is still room (US-LIC-02): one row per light zone 2 to 4 with its count, the thinnest zone (all with a tie)
 * and what to do next (P-09). Set apart, the cutting light and the plants that are not counted, each a row that opens the
 * list of its plants (US-LIC-05, P-10). The numbers come from the API, nothing is calculated here. The section has no
 * heading of its own: the sheet that holds it has its title (SG-HEAD-03).
 */
export function DistributionView({ distribution }: { distribution: Distribution }) {
  const hasZones = distribution.zones.length > 0;
  const nothingCounted = hasZones && distribution.zones.every((z) => z.count === 0);
  // The cutting light shows when it holds a plant: a row of 0 would only ask for a rule that nothing needs (SG-COPY-05).
  const cutting =
    distribution.cuttingLight !== null && distribution.cuttingLight.count > 0
      ? distribution.cuttingLight
      : null;
  // While nothing is counted, the empty text already names the plants without a zone: the row would say it a second time.
  const uncounted = nothingCounted ? 0 : distribution.uncounted.length;
  // The next step is shown once, for the first species without lux need (US-LIC-01, P-09).
  const first = distribution.lightNeedUnknown[0];
  return (
    <section aria-label={t("title")}>
      <PageSections>
        {nothingCounted ? (
          <NothingCounted distribution={distribution} />
        ) : (
          <>
            <TextPair>
              <p>{distribution.hint.text}</p>
              <NextAction>{distribution.hint.nextAction}</NextAction>
            </TextPair>
            {hasZones && <ZoneRows distribution={distribution} />}
          </>
        )}
        {(cutting || uncounted > 0) && <ApartRows cutting={cutting} uncounted={uncounted} />}
        {(cutting || uncounted > 0) && (
          <MoreHelp more={t("note")} className="px-4">
            {t("note.line")}
          </MoreHelp>
        )}
        {first && <LightNeedStep species={first} />}
      </PageSections>
    </section>
  );
}
