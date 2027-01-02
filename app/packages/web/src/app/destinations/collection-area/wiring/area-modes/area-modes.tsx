import { useLocation, useNavigate } from "react-router";
import type { Species, Specimen } from "@pflanzendex/core";
import {
  CollectionPage,
  FormGuard,
  type FormAddress,
  type FormPlant,
  type MeasureStart,
} from "@/collection";
import { LightPage, LightReferencePage } from "@/light";
import { CarePhasesPage, MeasurePage } from "@/care";
import { PokedexPage, SourceLink } from "@/pokedex";
import { SourceLinkContext } from "@/shared/patterns/elements/source-links/source-link-context";
import { WishlistPage, type WishOnTheWay, type WishToPlant } from "@/wishlist";
import { EquipmentPage } from "@/equipment";
import type { SpeciesLookup } from "@/app/flows/onboarding/onboarding-wizard/species-step/species-step";
import { plantIdOfPath } from "@/shared/patterns/navigation/navigation/navigation";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { belowIs } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { ReportActions } from "@/shared/patterns/navigation/page-header/add-action/add-action";
import { useQueryClient } from "@/shared/data";
import { plantSlots } from "../plant-slots/plant-slots";
import type { PlantGroup } from "../../../../sammlung-view";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../collection-area.de.json";

const t = texts(table);
/** The modes and arrangements of the area, compared as values (FR-QG-12). */
const MODE = {
  plants: "plants",
  equipment: "equipment",
  wishlist: "wishlist",
  species: "species",
} as const;
const GROUP = { phase: "phase" } as const;

type Token = () => Promise<string | undefined>;

/** The props of the area as the app wires it (see `CollectionArea`). */
export type AreaProps = {
  api: string;
  token: Token;
  onSpeciesChoose: () => void;
  onAdd?: () => void;
  /**
   * What the sheet "Pflanze anlegen" needs from the app (US-QS-32, SG-SHEET-09); without it the area has no such sheet. It is the
   * quick flow, or the long form for `species` (from the catalog or a bought wish); `onCreated` hands the new
   * specimen over (US-WUN-05) and `onDismiss` drops the species when the sheet is left without a plant.
   */
  addPlant?: {
    lookup: SpeciesLookup;
    species: Species | null;
    onCreated: (specimen: Specimen) => void;
    onDismiss: () => void;
    /** The bought wish whose plant the long form creates, and the way to drop its link (US-WUN-05); the sheet names it. */
    wish?: WishOnTheWay;
  };
  /** Starts the way from a bought wish to its specimen (US-WUN-05); the app wires it. */
  onCreateSpecimen?: (wish: WishToPlant) => void;
};

/** What the area passes to the mode it shows: the mode, the arrangement, the plant of the measure view and its forms. */
export type ModeProps = AreaProps & {
  view: "plants" | "species" | "wishlist" | "equipment";
  group: PlantGroup;
  managing: boolean;
  /** The address names the page "Lichtbedarf und Einstufung" (US-LIC-06, SG-NAV-04). */
  onReference: boolean;
  onCloseManage: () => void;
  onOpenManage: () => void;
  host: {
    onFullView: (open: boolean) => void;
    /** The trailing actions of the mode's bar (SG-HEAD-05): "+", and "Mehr" before it for the wishlist. */
    onActions: ReportActions;
  };
  /** The plant of the measure view, once it is known. */
  measure: { id: string; name: string } | null;
  /** The address names the measure view. */
  measureOpen: boolean;
  openMeasure: (m: { id: string; name: string }, start?: MeasureStart) => void;
  /** "Foto" of the plant layer asked for the photo picker; the measure view takes it once and calls `started`. */
  measureStart: { photo: boolean; started: () => void };
  leaveMeasure: () => void;
  measureSaved: () => void;
  form: FormAddress;
  formPlant: FormPlant;
};

/** A species is caught by creating a plant, so "+" of every view of plants and species starts the same flow (US-QS-32). */
const addOf = (p: ModeProps) => p.onAdd ?? p.onSpeciesChoose;

/** The shown mode of the area: its view, or the list of the plants with its forms (US-QS-14, US-QS-15). */
export function ModeBody(p: ModeProps) {
  const { api, token, host } = p;
  if (p.view === MODE.equipment)
    return (
      // The sources of the substrate components link like the sources of a species (US-SUB-01).
      <SourceLinkContext.Provider value={SourceLink}>
        <EquipmentPage api={api} token={token} host={host} />
      </SourceLinkContext.Provider>
    );
  if (p.view === MODE.wishlist)
    return (
      <WishlistPage
        api={api}
        token={token}
        host={host}
        {...(p.onCreateSpecimen ? { onCreateSpecimen: p.onCreateSpecimen } : {})}
      />
    );
  if (p.view === MODE.species)
    return <PokedexPage api={api} token={token} host={host} onAdd={addOf(p)} />;
  if (p.onReference) return <LightReferencePage api={api} token={token} />;
  if (p.managing) return <ManageView api={api} token={token} onClose={p.onCloseManage} />;
  const plants =
    p.group === GROUP.phase ? (
      <CarePhasesPage api={api} token={token} host={host} onAdd={addOf(p)} />
    ) : (
      <PlantsMode {...p} />
    );
  // "Messen" is a modal sheet at full height above the plants (US-QS-32, SG-SHEET-02): the list stays behind it, and the sheet
  // comes as soon as its plant is read (a reload at its address), so the page never waits behind a loader.
  return (
    <>
      {plants}
      {p.measure ? (
        <FormGuard form={p.form}>
          <MeasurePage
            api={api}
            token={token}
            specimen={p.measure}
            onBack={p.leaveMeasure}
            asking={p.form.asking}
            onDone={() => p.form.leave()}
            onSaved={p.measureSaved}
            startWithPhoto={p.measureStart.photo}
            onPhotoStarted={p.measureStart.started}
          />
        </FormGuard>
      ) : null}
    </>
  );
}

/**
 * "Standorte und Lichtzonen" with its way back. Opened from the page of a plant, the chevron names the plant and takes the
 * step of system Back (SG-HEAD-04, SG-NAV-05, issue 3477); from anywhere else it closes to the Sammlung.
 */
function ManageView({ api, token, onClose }: { api: string; token: Token; onClose: () => void }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const toPlant = belowIs(state, (pathname) => plantIdOfPath(pathname) !== null);
  return (
    <FullView
      headingId="light-title"
      title={t("manage.title")}
      back={
        toPlant
          ? { label: t("manage.back.plant"), onBack: () => void navigate(-1) }
          : { label: t("manage.back"), onBack: onClose }
      }
    >
      <LightPage api={api} token={token} hosted />
    </FullView>
  );
}

/** The plants themselves, with the parts of other modules wired into the plant layer (US-QS-23). */
function PlantsMode(p: ModeProps) {
  const { api, token, host } = p;
  const slots = plantSlots(api, token, useQueryClient());
  return (
    <CollectionPage
      api={api}
      token={token}
      onSpeciesChoose={p.onSpeciesChoose}
      {...(p.onAdd ? { onAdd: p.onAdd } : {})}
      host={host}
      {...(p.group === "location" ? { groupBy: "location" as const } : {})}
      onMeasure={p.openMeasure}
      onManage={p.onOpenManage}
      plantSlots={slots}
      formAddress={p.form}
      formPlant={p.formPlant}
    />
  );
}
