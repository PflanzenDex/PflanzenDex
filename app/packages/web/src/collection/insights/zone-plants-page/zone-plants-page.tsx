import {
  zoneLabel,
  type Distribution,
  type UncountedReason,
  type ZonePlant,
} from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import {
  PLANTS_MODE_ADDRESS,
  UNCOUNTED_LIST,
  plantAddress,
  plantLocationAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState, useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import table from "./zone-plants-page.de.json";

const t = texts(table);

type Entry = ZonePlant & { reason?: UncountedReason };
type Listing = { title: string; label: string; plants: readonly Entry[]; uncounted: boolean };

/** The plants behind a row of the page "Lichtzonen": a zone of the account (Zone 1 too), or the plants that no zone counts (US-LIC-05). */
function listingOf(distribution: Distribution, id: string): Listing | null {
  if (id === UNCOUNTED_LIST)
    return {
      title: t("uncounted.title"),
      label: t("list.uncounted"),
      plants: distribution.uncounted,
      uncounted: true,
    };
  const cutting = distribution.cuttingLight ? [distribution.cuttingLight] : [];
  const found = [...distribution.zones, ...cutting].find((z) => z.zone.id === id);
  if (!found) return null;
  const name = zoneLabel(found.zone.name);
  return { title: name, label: t("list.zone", { name }), plants: found.plants, uncounted: false };
}

/**
 * One plant of the list. A plant whose zone is unknown names its reason and leads to the place where its zone is set: the tab
 * "Standort" of the plant (US-LIC-05, P-09). A cutting under the cutting light stays uncounted with any zone set, so it offers
 * no "Zone setzen"; it names its reason and leads to its page (FX-41.7, issue 1917). Every other plant leads to its page and
 * says where it stands.
 */
function PlantRow({ plant, uncounted }: { plant: Entry; uncounted: boolean }) {
  const common = { title: plant.name, linkState: pushedState(), variant: "list" as const };
  if (uncounted && plant.reason === "zoneUnknown")
    return (
      <GroupedRow
        {...common}
        to={plantLocationAddress(plant.id)}
        meta={t(`reason.${plant.reason}`)}
        trailing={t("zone.set")}
      />
    );
  const meta = uncounted && plant.reason ? t(`reason.${plant.reason}`) : plant.location;
  return <GroupedRow {...common} to={plantAddress(plant.id)} {...(meta ? { meta } : {})} />;
}

/**
 * The plants behind one row of the page "Lichtzonen" as a page of the Sammlung (US-LIC-05, US-QS-32, SG-NAV-04): the name of
 * the zone as its heading, the chevron back to the plants, one row per plant. Every plant opens its page; a plant that no
 * zone counts says why and opens the place where its zone is set (P-09, P-10). A list that names no zone, or no plant any
 * more, keeps its address and says so (SG-NAV-09).
 */
export function ZonePlantsPage({ id, distribution }: { id: string; distribution: Distribution }) {
  const parent = useParentBack("collection", "plant");
  const back = { label: parent.label, onBack: parent.onBack };
  const listing = listingOf(distribution, id);
  if (!listing)
    return (
      <FullView title={t("title")} back={back}>
        <EmptyState
          variant="error"
          level={2}
          title={t("notFound")}
          action={{ label: t("notFound.action"), to: PLANTS_MODE_ADDRESS, replace: true }}
        />
      </FullView>
    );
  return (
    <FullView title={listing.title} back={back}>
      {listing.plants.length === 0 ? (
        <EmptyState
          level={2}
          title={t("empty.title")}
          action={{ label: t("empty.action"), to: PLANTS_MODE_ADDRESS, replace: true }}
        />
      ) : (
        <ul aria-label={listing.label} className={GROUP}>
          {listing.plants.map((plant) => (
            <PlantRow key={plant.id} plant={plant} uncounted={listing.uncounted} />
          ))}
        </ul>
      )}
    </FullView>
  );
}
