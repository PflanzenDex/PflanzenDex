// The neighbours of the species page (US-QS-34, "neighbours"): the species before and after it in the order of the list that
// opened it.
import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import {
  pushedPageAddress,
  useParentBack,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useWalk, type Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { walkActions } from "@/shared/patterns/navigation/walk/walk-step/walk-step";
import { PANE_BAR } from "@/shared/patterns/responsive/layer-sheet/layer-host/page-slot/pane-classes";
import { headingOf } from "../profile-view/profile-view";
import { ProfileSkeleton } from "../profile-view/profile-view.skeleton";
import { isCarePage, SPECIES_TAB_PARAM } from "./care-page/care-address";
import type { SpeciesPageProps } from "./species-page.props";
import table from "./species-page.de.json";

const t = texts(table);

type Back = { label: string; onBack: () => void };

/** The steps in the bar of a species page; nothing for a page that no list opened. */
export function speciesSteps(walk: Walk) {
  return walkActions(undefined, walk, { previous: t("walk.previous"), next: t("walk.next") });
}

/**
 * The walk of the species page: a step keeps the chosen tab and, beside a list, the parts of that list in the address. The page
 * of my care profile has no neighbours.
 */
export function useSpeciesWalk(
  props: Pick<SpeciesPageProps, "tab" | "profileSection"> & { openId: string },
): Walk {
  const tab = props.tab ?? "discover";
  const { search } = useLocation();
  const { parent } = useParentBack(tab, "species");
  return useWalk({
    id: props.openId,
    address: (id) => pushedPageAddress(tab, "species", id),
    off: props.profileSection !== undefined && isCarePage(search),
    keep: [SPECIES_TAB_PARAM],
    below: parent,
  });
}

/** The header of a walked page while its species is read or cannot be read: the steps keep their place. */
export function SpeciesHead(props: { walk: Walk; back: Back; pane: boolean; fallback?: boolean }) {
  const actions = speciesSteps(props.walk);
  const header = (
    <PageHeader
      sticky={false}
      headingId="species-title"
      heading={headingOf(props.pane)}
      title={t("walk.title")}
      back={props.back}
      {...(actions ? { actions } : {})}
      {...(props.pane ? { bar: true } : {})}
      {...(props.fallback ? { fallback: true } : {})}
    />
  );
  return props.pane ? (
    <div data-pane-bar className={PANE_BAR}>
      {header}
    </div>
  ) : (
    header
  );
}

/**
 * While a species is read: the skeleton of its profile. A walked page keeps its header with the steps meanwhile, so they do
 * not vanish under the finger.
 */
export function SpeciesLoading(props: {
  walk: Walk;
  back: Back;
  pane: boolean;
  picture: boolean;
  notes: ReactNode;
}) {
  const { walk, back, pane } = props;
  const skeleton = (
    <ProfileSkeleton
      pane={pane}
      picture={props.picture}
      headless={walk.listed}
      {...(pane ? { notice: props.notes } : {})}
    />
  );
  if (!walk.listed) return skeleton;
  const head = <SpeciesHead walk={walk} back={back} pane={pane} fallback />;
  return pane ? (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {head}
      {skeleton}
    </div>
  ) : (
    <Stack dense>
      {head}
      {skeleton}
    </Stack>
  );
}
