import type { Species, Specimen } from "@pflanzendex/core";
import {
  CollectionPage,
  DifficultyPage,
  formText,
  type FormAddress,
  type FormPlant,
  type MeasureStart,
} from "@/collection";
import { LightPage } from "@/light";
import { CarePhasesPage, MeasurePage } from "@/care";
import { PokedexPage } from "@/pokedex";
import { WishlistPage, type WishToPlant } from "@/wishlist";
import { EquipmentPage } from "@/equipment";
import type { SpeciesLookup } from "@/app/flows/onboarding/onboarding-wizard/species-step/species-step";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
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
const SORT = { difficulty: "difficulty" } as const;
const GROUP = { phase: "phase" } as const;

type Token = () => Promise<string | undefined>;

/** The props of the area as the app wires it (see `CollectionArea`). */
export type AreaProps = {
  api: string;
  token: Token;
  newSpecies: Species | null;
  onSpeciesChoose: () => void;
  onAdd?: () => void;
  /** What the sheet "Pflanze anlegen" needs from the app (US-QS-32, SG-SHEET-09); without it the area has no such sheet. */
  addPlant?: { lookup: SpeciesLookup; onMore: (species: Species) => void };
  onCompleted: (specimen: Specimen) => void;
  onOpenSpecies?: (id: string) => void;
  /** Starts the way from a bought wish to its specimen (US-WUN-05); the app wires it. */
  onCreateSpecimen?: (wish: WishToPlant) => void;
};

/** What the area passes to the mode it shows: the mode, the arrangement, the plant of the measure view and its forms. */
export type ModeProps = AreaProps & {
  view: "plants" | "species" | "wishlist" | "equipment";
  sort: "pokedex" | "difficulty";
  group: PlantGroup;
  managing: boolean;
  onCloseManage: () => void;
  onOpenManage: () => void;
  host: {
    onCaption: (t: string | null) => void;
    onFullView: (open: boolean) => void;
    /** The trailing actions of the mode's bar (SG-HEAD-05); only the wishlist reports them. */
    onActions: (actions: PageActions | null) => void;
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

/** The shown mode of the area: its view, or the list of the plants with its forms (US-QS-14, US-QS-15). */
export function ModeBody(p: ModeProps) {
  const { api, token, host } = p;
  // The measure view waits for its plant (US-QS-14, D5): a shown loader holds until the plant has been there for the hold.
  const measuring = useHeldLoader(p.measureOpen && p.measure === null);
  if (p.view === MODE.equipment) return <EquipmentPage api={api} token={token} host={host} />;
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
    return p.sort === SORT.difficulty ? (
      <DifficultyPage api={api} token={token} host={host} />
    ) : (
      <PokedexPage
        api={api}
        token={token}
        host={host}
        {...(p.onOpenSpecies ? { onOpenSpecies: p.onOpenSpecies } : {})}
      />
    );
  if (p.managing)
    return (
      <FullView
        headingId="light-title"
        title={t("manage.title")}
        back={{ label: t("manage.back"), onBack: p.onCloseManage }}
      >
        <LightPage api={api} token={token} hosted />
      </FullView>
    );
  if (measuring)
    return (
      <DelayedSkeleton>
        <p role="status" className="text-sm text-muted-foreground">
          {formText("loading")}
        </p>
      </DelayedSkeleton>
    );
  if (p.measure)
    return (
      <MeasurePage
        api={api}
        token={token}
        specimen={p.measure}
        onBack={p.leaveMeasure}
        onSaved={p.measureSaved}
        startWithPhoto={p.measureStart.photo}
        onPhotoStarted={p.measureStart.started}
      />
    );
  if (p.group === GROUP.phase && !p.newSpecies)
    return <CarePhasesPage api={api} token={token} host={host} />;
  return <PlantsMode {...p} />;
}

/** The plants themselves, with the parts of other modules wired into the plant layer (US-QS-23). */
function PlantsMode(p: ModeProps) {
  const { api, token, host } = p;
  const slots = plantSlots(api, token, useQueryClient());
  return (
    <CollectionPage
      api={api}
      token={token}
      newSpecies={p.newSpecies}
      onSpeciesChoose={p.onSpeciesChoose}
      {...(p.onAdd ? { onAdd: p.onAdd } : {})}
      onCompleted={p.onCompleted}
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
