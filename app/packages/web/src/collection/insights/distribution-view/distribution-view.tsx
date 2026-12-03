import type { CSSProperties } from "react";
import type { NotCounted, Distribution } from "@pflanzendex/core";
import { cn } from "@/shared/lib/utils";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { NextAction, Quiet, SUBTITLE } from "../../specimens/cards/parts/parts";
import { zoneLabel } from "@pflanzendex/core";
import { LightNeedAction } from "@/light";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./distribution-view.de.json";

const t = texts(table);

/**
 * Every bar is neutral, the thinnest zone's too: green marks an action or a selection only (SG-COLOR-01), and a thin
 * zone is no deviation to look at (SG-COLOR-04). The words "am leersten" carry the meaning of the thinnest zone (DS-38, SG-COLOR-05).
 */
const bar = "block h-full w-[calc(var(--value)*1%)] rounded-full bg-muted-foreground";

const specimens = (count: number) =>
  t(count === 1 ? "specimens.one" : "specimens.other", { count });

/** What was not counted and why; nothing disappears silently (P-10). Empty if everything is counted. */
function notCounted(n: NotCounted): string | null {
  const share = [
    n.cuttingLight > 0 && t("not.cutting", { count: n.cuttingLight }),
    n.archived > 0 && t("not.archived", { count: n.archived }),
    n.zoneUnknown > 0 && t("not.zone", { count: n.zoneUnknown }),
  ].filter(Boolean);
  return share.length === 0 ? null : t("not.line", { list: share.join(", ") });
}

/** The next step of an unknown light need, inline: the species page opens in the Sammlung, the tab of this view (US-QS-32). */
function LightNeedStep({ species }: { species: { speciesId: string; speciesName: string } }) {
  return (
    <LightNeedAction
      speciesId={species.speciesId}
      speciesName={species.speciesName}
      tab="collection"
      inline
    />
  );
}

/**
 * Where there is still room (US-LIC-02): specimens per light zone 2 to 4, the thinnest zone (all with a tie) and what
 * to do next (P-09). Cutting light does not count; the numbers come from the API, nothing is calculated here.
 */
export function DistributionView({ distribution }: { distribution: Distribution }) {
  const thin = new Set(distribution.thinnest.map((z) => z.id));
  const highest = Math.max(1, ...distribution.zones.map((z) => z.count));
  const rest = notCounted(distribution.notCounted);
  // The next step is shown once, for the first species without lux need, at the end of the not-counted line (US-LIC-01, P-09).
  const first = distribution.lightNeedUnknown[0];
  return (
    <section
      aria-labelledby="distribution-title"
      className="mb-5 grid gap-1 rounded-card bg-secondary px-4 pb-3 pt-1 text-secondary-foreground"
    >
      <h2 id="distribution-title" className={cn(SUBTITLE, "mt-3")}>
        {t("title")}
      </h2>
      <p>{distribution.hint.text}</p>
      <NextAction>{distribution.hint.nextAction}</NextAction>
      {distribution.zones.length > 0 && (
        <ul aria-label={t("zones.label")} className="m-0 my-3 grid list-none gap-2.5 p-0">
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
      )}
      <Quiet>{t("note")}</Quiet>
      {(rest || first) && (
        <Quiet>
          {rest}
          {first && (
            <>
              {" "}
              <LightNeedStep species={first} />
            </>
          )}
        </Quiet>
      )}
    </section>
  );
}
