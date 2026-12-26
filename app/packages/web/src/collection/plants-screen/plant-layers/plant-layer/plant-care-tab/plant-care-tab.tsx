import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { PageGuard } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/page-guard";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { refusalText } from "@/shared/lib/error-text";
import { germanNameOf } from "@/shared/species-name/species-name";
import { Button } from "@/shared/ui/button";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { ErrorNotice } from "../../../../specimens/cards/parts/parts";
import { Observations } from "../../../../markers/repot/repot-plan/observations/observations";
import { RepotPlanSection, useRepotPlan } from "../../../../markers/repot/repot-plan/repot-plan";
import { CareProfileSectionSkeleton } from "../../../../care-profile-page/care-profile-page.skeleton";
import { scrollStep } from "./scroll-step";
import { ProfileSection } from "./profile-section/profile-section";
import table from "./plant-care-tab.de.json";

const t = texts(table);

const CareProfile = lazy(() =>
  import("../../../../care-profile-page/care-profile-page").then((m) => ({
    default: m.CareProfileSection,
  })),
);

/** The anchors of the sections of "Pflege" that the address can name (`&teil=profil|umtopfen`, an address of the former parts). */
const ANCHOR = { profil: "pflege-profil", umtopfen: "pflege-umtopfen" } as const;
const PART_PARAM = "teil";

/** What the repot section needs: the access to the plan and the action of "Umtopfen eintragen" (US-BES-19). */
export type RepotPart = { access: PhotoAccess; onRepot: () => void };

/**
 * An address from the time of the second segmented control (`&teil=profil|umtopfen`, issue 1968, Q11) still works: the tab opens
 * with that section at its top. It scrolls once for an address (and again when the keeper takes another one), not on every
 * change of what the page offers; nothing replaces or pushes an entry, and no other value moves the page. A section that the
 * page does not offer (the repot planner is off) is not scrolled to.
 */
function useScrollToPart(offered: { umtopfen: boolean }) {
  const [params] = useSearchParams();
  const part = params.get(PART_PARAM);
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    const step = scrollStep(scrolledTo.current, part, offered.umtopfen);
    scrolledTo.current = step.state;
    if (step.target)
      document.getElementById(ANCHOR[step.target])?.scrollIntoView?.({ block: "start" });
  }, [part, offered.umtopfen]);
}

/**
 * The name line under the title: the own name of the plant. A plant without one is named like its species, which heads the card
 * below, so the line is left out.
 */
function ownName(card: SpecimenCard): string | undefined {
  const latin = card.speciesLatinName;
  const heading = latin && (germanNameOf(latin, card.speciesGermanName ?? null) ?? latin);
  return card.name === heading ? undefined : card.name;
}

/**
 * The page "Pflegeprofil" of one plant (US-BES-09, US-QS-23, US-QS-32, SG-SHEET-01): the own care profile of its species with
 * the existing editor. Its chevron and "Abbrechen" go back to the plant, which shows as it was.
 */
export function CareProfilePage(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  back: { label: string; onBack: () => void };
}) {
  // The plant on the tab the address names: the page below a direct link.
  const below = new URLSearchParams(useLocation().search);
  below.delete(PLANT_SUBPAGE_PARAM);
  return (
    // Changed input asks before it is left (SG-FORM-06).
    <PageGuard onBack={props.back.onBack} parentSearch={`?${below.toString()}`}>
      {(onBack) => (
        // The plant's own name is the first line under the title (SG-HEAD-01, US-QS-32).
        <FullView
          title={t("profile.title")}
          subject={ownName(props.card)}
          back={{ label: props.back.label, onBack }}
        >
          {/* The profile's own shape while its chunk loads, at once: the keeper opened the page (US-QS-14, DS-57). */}
          <Suspense fallback={<CareProfileSectionSkeleton label={t("profile.loading")} />}>
            <CareProfile
              api={props.access.api}
              token={props.access.token}
              speciesId={props.card.speciesId}
              onCancel={onBack}
            />
          </Suspense>
        </FullView>
      )}
    </PageGuard>
  );
}

/**
 * The page "Beobachtungen" of one plant (US-BES-19, US-QS-32, SG-NAV-04): the three observations, ticked here. The plan is read
 * while the page is open, and a tick reloads it, so the line of the part follows at once. Its chevron goes back to the plant.
 */
export function RepotSignsPage(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  back: { label: string; onBack: () => void };
}) {
  const plan = useRepotPlan(props.card, props.access);
  // The first read holds its status once shown (D5); what it replaces waits for the hold. A refetch keeps the data
  // on screen and has no status of its own (useRequest is pending only without data).
  const loading = useHeldLoader(plan.status === "pending");
  return (
    // The plant's name is the first line under the title (SG-HEAD-01, US-QS-32).
    <FullView title={t("signs.layerTitle")} subject={props.card.name} back={props.back}>
      {loading ? (
        <DelayedSkeleton>
          <p role="status" className="text-sm text-muted-foreground">
            {t("signs.loading")}
          </p>
        </DelayedSkeleton>
      ) : null}
      {!loading && plan.status === "error" ? (
        <ErrorNotice>
          <p>{t("signs.failed")}</p>
          {plan.error ? <p>{refusalText(plan.error)}</p> : null}
          <Button type="button" variant="tinted" onClick={plan.retry}>
            {t("signs.retry")}
          </Button>
        </ErrorNotice>
      ) : null}
      {!loading && plan.value !== undefined && !plan.value.hidden ? (
        <Observations
          access={props.access}
          id={props.card.id}
          hints={plan.value.hints}
          reload={plan.retry}
        />
      ) : null}
    </FullView>
  );
}

/**
 * "Pflege" of the plant page (US-QS-23, issue 1968, owner answer Q11): one scrolling tab with the sections "Behandlungen" and
 * "Pflegephase" (`care`, a slot of the care module), "Pflegeprofil" with the values that apply and its page, and "Umtopfen"
 * (US-BES-19) for a plant while the repot planner is on. There is no second segmented control: a second level is a section label.
 * Each section loads and fails on its own (P-10).
 */
export function PlantCareTab(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  care: ReactNode;
  repot?: RepotPart | undefined;
}) {
  const plan = useRepotPlan(props.card, props.repot?.access);
  // The section is offered for a plant unless the keeper switched the planner off; it shows its own loading and error state.
  const repotOffered = props.repot !== undefined && plan.value?.hidden !== true;
  // An address that names it scrolls to it once the plan has answered: while it loads or fails the place is not known.
  useScrollToPart({ umtopfen: repotOffered && plan.status === "ready" });
  return (
    // The room under the last section: the end of a scrolled page leaves no control of the tab at the top-left corner of the
    // window, under the back control of the bar, where it would be half hidden (WCAG 2.5.8, axe `target-size`).
    <div className="pb-12">
      <PageSections>
        {props.care}
        <div id={ANCHOR.profil} className="scroll-mt-4">
          <ProfileSection card={props.card} access={props.access} />
        </div>
        {repotOffered && props.repot ? (
          <RepotPlanSection
            card={props.card}
            plan={plan}
            access={props.repot.access}
            anchorId={ANCHOR.umtopfen}
            onRepot={props.repot.onRepot}
          />
        ) : null}
      </PageSections>
    </div>
  );
}
