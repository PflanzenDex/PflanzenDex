import type { CSSProperties } from "react";
import type { NotCounted, Distribution } from "@pflanzendex/core";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { NextAction } from "../../specimens/cards/parts/parts";
import { zoneLabel } from "@pflanzendex/core";
import { LightNeedAction } from "@/light";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import {
  ADD_PLANT_ADDRESS,
  todayAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { MoreHelp } from "@/shared/ui/more-help";
import table from "./distribution-view.de.json";

const t = texts(table);

/**
 * Every bar is neutral, the thinnest zone's too: green marks an action or a selection only (SG-COLOR-01), and a thin
 * zone is no deviation to look at (SG-COLOR-04). The words "am leersten" carry the meaning of the thinnest zone (DS-38, SG-COLOR-05).
 */
const bar = "block h-full w-[calc(var(--value)*1%)] rounded-full bg-muted-foreground";

const specimens = (count: number) =>
  t(count === 1 ? "specimens.one" : "specimens.other", { count });

/**
 * What was not counted and why, in one line; nothing disappears silently (P-10). Archived plants need no mention: they
 * have their own list. Empty if everything is counted. `withoutZone` is left out where the view already says it.
 */
function notCounted(n: NotCounted, withoutZone: boolean): string | null {
  const share = [
    n.cuttingLight > 0 && t("not.cutting", { count: n.cuttingLight }),
    withoutZone && n.zoneUnknown > 0 && t("not.zone", { count: n.zoneUnknown }),
  ].filter(Boolean);
  return share.length === 0 ? null : t("not.line", { list: share.join(", ") });
}

/** The one line of the plants that were not counted; the rule of precedence stays behind "Mehr erfahren" (SG-COPY-05, US-QS-32). */
function UncountedLine({ line }: { line: string }) {
  return <MoreHelp more={t("note")}>{line}</MoreHelp>;
}

/** The next step of an unknown light need: a button of full size, the species page opens in the Sammlung (US-QS-32, SG-TOUCH-01). */
function LightNeedStep({ species }: { species: { speciesId: string; speciesName: string } }) {
  return (
    <div className="flex">
      <LightNeedAction
        speciesId={species.speciesId}
        speciesName={species.speciesName}
        tab="collection"
      />
    </div>
  );
}

/** One row per adult zone: the count and, for the thinnest zones, the words "am leersten"; the bar is decoration. */
function ZoneRows({ distribution }: { distribution: Distribution }) {
  const thin = new Set(distribution.thinnest.map((z) => z.id));
  const highest = Math.max(1, ...distribution.zones.map((z) => z.count));
  return (
    <ul aria-label={t("zones.label")} className="m-0 grid list-none gap-2.5 p-0">
      {distribution.zones.map(({ zone, count }) => (
        <li key={zone.id} className="grid gap-1 break-words">
          {/* The count and "am leersten" break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
          <span>
            {metaParts(
              <>
                {zoneLabel(zone.name)}: {specimens(count)}
                {thin.has(zone.id) && " · "}
                {thin.has(zone.id) && <strong>{t("thinnest")}</strong>}
              </>,
            )}
          </span>
          <span
            aria-hidden="true"
            className="block h-2 w-full overflow-hidden rounded-full bg-background"
          >
            <span
              data-bar=""
              className={bar}
              style={{ "--value": (count / highest) * 100 } as CSSProperties}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * No plant stands in a zone yet, so there is nothing to compare and no zone row to draw (SG-LIST-05). The text fits the
 * account (SG-STATE-01, owner answer Q12, F-0132): plants without a zone get the step that gives them one, an account
 * without any plant gets "Pflanze anlegen", and an account with cuttings only keeps the line of the core.
 */
function NothingCounted({ distribution }: { distribution: Distribution }) {
  const { zoneUnknown, cuttingLight } = distribution.notCounted;
  const rest = notCounted(distribution.notCounted, false);
  return (
    <>
      {zoneUnknown > 0 ? (
        <EmptySection
          text={t(zoneUnknown === 1 ? "empty.zone.one" : "empty.zone.other", {
            count: zoneUnknown,
          })}
          action={{ label: t("empty.locate"), to: todayAddress("hints") }}
        />
      ) : cuttingLight > 0 ? (
        <p>{distribution.hint.text}</p>
      ) : (
        <EmptySection
          text={t("empty.none")}
          action={{ label: t("empty.add"), to: ADD_PLANT_ADDRESS }}
        />
      )}
      {rest && <UncountedLine line={rest} />}
    </>
  );
}

/**
 * Where there is still room (US-LIC-02): specimens per light zone 2 to 4, the thinnest zone (all with a tie) and what
 * to do next (P-09). Cutting light does not count; the numbers come from the API, nothing is calculated here. The section
 * has no heading of its own: the sheet that holds it has its title (SG-HEAD-03).
 */
export function DistributionView({ distribution }: { distribution: Distribution }) {
  const hasZones = distribution.zones.length > 0;
  const nothingCounted = hasZones && distribution.zones.every((z) => z.count === 0);
  const rest = notCounted(distribution.notCounted, true);
  // The next step is shown once, for the first species without lux need, below the not-counted line (US-LIC-01, P-09).
  const first = distribution.lightNeedUnknown[0];
  return (
    <section
      aria-label={t("title")}
      className="mb-5 grid gap-3 rounded-card bg-secondary px-4 py-3 text-secondary-foreground"
    >
      {nothingCounted ? (
        <NothingCounted distribution={distribution} />
      ) : (
        <>
          <div className="grid gap-1">
            <p>{distribution.hint.text}</p>
            <NextAction>{distribution.hint.nextAction}</NextAction>
          </div>
          {hasZones && <ZoneRows distribution={distribution} />}
          {rest && <UncountedLine line={rest} />}
          {first && <LightNeedStep species={first} />}
        </>
      )}
    </section>
  );
}
