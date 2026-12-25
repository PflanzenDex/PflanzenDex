import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ADD_PLANT_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import type { LightOverview, LightOverviewRow } from "../../shared/light-api/light-api";
import { shownSpeciesName, zoneLabel } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { texts } from "@/shared/lib/text-rules/texts";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { LightNeedAction } from "../../shared/ui/light-need-action/light-need-action";
import table from "../../light.de.json";

const t = texts(table);

/** Species per page until the layout measures the free height of the layer (starting value, assumption; issue 1155). */
const PAGE_SIZE = 4;

const lux = new Intl.NumberFormat("de-DE");

/**
 * One species: its name, zone and lux need, and where it stands; unknown values say so (P-08). An unknown lux need names
 * the next step on the row itself (P-09).
 */
function Row({ r }: { r: LightOverviewRow }) {
  // The zone is one part of a line joined by " · " (US-QS-32): the cutting light reads "Zone 1 (Stecklingslicht)".
  const zone = r.zone ? zoneLabel(r.zone.name, { inLine: true }) : t("overview.zoneUnknown");
  const need = r.lightDemandLux === null ? t("overview.unknown") : lux.format(r.lightDemandLux);
  const german = r.germanName ?? null;
  const lines = speciesLines(r.speciesName, german, zone, t("overview.need", { lux: need }));
  return (
    <div className="min-w-0 break-words rounded-lg border border-border p-3 text-sm">
      <TextPair>
        <span className="text-base font-semibold">{lines.title}</span>
        {/* The zone and the light need break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
        <span className="tabular-nums text-muted-foreground">{metaParts(lines.meta)}</span>
        {r.position ? <span>{r.position.description}</span> : null}
        {r.lightNeedUnknown ? (
          <span className="pt-1">
            <LightNeedAction
              speciesId={r.speciesId}
              speciesName={shownSpeciesName(r.speciesName, german)}
              tab="collection"
            />
          </span>
        ) : null}
      </TextPair>
    </div>
  );
}

/**
 * US-LIC-03: species by light hunger with position recommendations. In the layer the species are compact rows paged by
 * its free height instead of a table that scrolls the layer (US-QS-15, issue 1155); a species with an unknown lux need
 * has no position and stays last, with its next step on the row (P-09, P-10).
 */
export function LightOverviewView(props: { data: LightOverview }) {
  const { data } = props;
  return (
    <section aria-labelledby="overview" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Stack fill>
        <h2 id="overview" className="text-base font-semibold">
          {t("overview.title")}
        </h2>
        {data.rows.length === 0 ? (
          // One line and the step that fills it: the add-plant form, not the collection (F-0189, SG-COPY-02)
          <EmptySection
            text={t("overview.none.line")}
            action={{ label: t("overview.none.action"), href: ADD_PLANT_ADDRESS }}
          />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("overview.intro")}</p>
            <ScrollEntries
              items={data.rows}
              pageSize={PAGE_SIZE}
              label={t("overview.list")}
              getKey={(r) => r.speciesId}
              renderItem={(r) => <Row r={r} />}
            />
          </>
        )}
      </Stack>
    </section>
  );
}
