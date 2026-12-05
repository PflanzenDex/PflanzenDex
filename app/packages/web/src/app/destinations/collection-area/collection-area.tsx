import { Suspense, useMemo, useState, type ReactNode } from "react";
import { PlantsViewLayer, UnsavedInputDialog, ViewLayer, usePlantForm } from "@/collection";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { usePlantPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { AddPlant } from "@/app/flows";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { AreaHeader } from "./area-header/area-header";
import {
  PLANT_GROUPS,
  SPECIES_SORTS,
  useManage,
  usePlantGroup,
  useSammlungView,
  useSpeciesSort,
  type PlantGroup,
  type SammlungView,
} from "../../sammlung-view";
import { ModeBody, type AreaProps } from "./wiring/area-modes/area-modes";
import { useCollectionFollowsCare } from "./wiring/collection-follows-care/collection-follows-care";
import { CollectionModeSkeleton } from "./collection-area.skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./collection-area.de.json";
import type { FormAddress } from "@/collection";

/**
 * What the shown mode reports to the area: its caption, whether it is a full view with its own heading, and the trailing
 * actions of its bar (the plants and the wishlist, SG-HEAD-05). The actions belong to the mode that reported them: a mode
 * that is still on its way to the screen must not show those of the one before it, so another mode starts without any.
 */
function useHostState(view: SammlungView) {
  const [caption, setCaption] = useState<string | null>(null);
  const [fullView, setFullView] = useState(false);
  const [actions, setActions] = useState<PageActions | null>(null);
  const [actionsOf, setActionsOf] = useState(view);
  if (actionsOf !== view) {
    setActionsOf(view);
    setActions(null);
  }
  const host = useMemo(
    () => ({ onCaption: setCaption, onFullView: setFullView, onActions: setActions }),
    [],
  );
  return { caption, fullView, actions, host };
}

/** The mode of the area: the page of a plant is a page of the plants, whatever mode the device remembers (FX-41.2). */
function useAreaView() {
  const mode = useSammlungView();
  const onPlant = usePlantPageId() !== null;
  return { choose: mode.choose, view: onPlant ? ("plants" as const) : mode.view, onPlant };
}

/**
 * The destination "Sammlung" (US-QS-14): a switch between the plants (`collection`, with measuring from `care`), the
 * species (`pokedex`, or the comparison by difficulty from `collection`) and the wishlist (`wishlist`). The plants can be
 * grouped by care phase (`care`) or by location, and "Standorte verwalten" opens the locations and light zones (`light`)
 * as a view of its own with a way back. The app wires the modules (they do not know each other); every mode is a lazy
 * part that loads only when it is chosen. The measure view and the forms of a plant are full views with an address
 * (US-QS-15): Back closes them, a reload opens them again, and typed input is asked about before Back leaves it. A form
 * of the collection or the measure view replaces the title area, because it has its own heading and a way back. Every
 * mode is one screen (US-QS-19, issue 1029, US-QS-15): its content takes the free height and scrolls inside the frame.
 */
export function CollectionArea(props: AreaProps & { page?: ReactNode }) {
  const { page, ...area } = props;
  const { view, choose, onPlant } = useAreaView();
  const { sort, choose: chooseSort } = useSpeciesSort();
  const { group, choose: chooseGroup } = usePlantGroup();
  const manage = useManage();
  useCollectionFollowsCare();
  const plantForm = usePlantForm(area.api, area.token, view === "plants");
  const { form, measureOpen } = plantForm;
  const { caption, fullView, actions, host } = useHostState(view);
  const managing = !onPlant && view === "plants" && manage.open;
  // The forms of a plant are sheets above the plants (SG-SHEET-02): they replace nothing, so the title area stays. The page of a
  // plant has its own header with its way back, so the area's title and switch stay away (SG-HEAD-04).
  const own = view === "plants" && (onPlant || fullView || managing);
  const plantsOnScreen = view === "plants" && !own && form.kind === null;
  return (
    <LayerHost className="min-h-0" page={page} reservePane>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {own ? null : (
          <AreaHeader view={view} caption={caption} onChoose={choose} actions={actions} />
        )}
        <FormFrame form={form}>
          <Suspense fallback={<CollectionModeSkeleton shape={{ view, sort, group, managing }} />}>
            <ModeBody
              {...area}
              view={view}
              sort={sort}
              group={group}
              managing={managing}
              onCloseManage={() => manage.setOpen(false)}
              onOpenManage={() => manage.setOpen(true)}
              host={host}
              measure={plantForm.measure}
              measureOpen={measureOpen}
              openMeasure={plantForm.openMeasure}
              measureStart={plantForm.measureStart}
              leaveMeasure={plantForm.leaveMeasure}
              measureSaved={plantForm.measureSaved}
              form={form}
              formPlant={plantForm.formPlant}
            />
          </Suspense>
        </FormFrame>
      </div>
      {plantsOnScreen ? (
        <GroupLayer group={group} onGroup={chooseGroup} onManage={() => manage.setOpen(true)} />
      ) : null}
      {view === "plants" && !onPlant && area.addPlant ? (
        <AddPlantLayer {...area} addPlant={area.addPlant} />
      ) : null}
      {view === "species" ? (
        <ViewLayer
          group={sort}
          options={SPECIES_SORTS}
          onGroup={chooseSort}
          label={t("species.order")}
        />
      ) : null}
      <UnsavedInputDialog open={form.asking} onKeep={form.keepEditing} onDiscard={form.discard} />
    </LayerHost>
  );
}

/**
 * The notice of the last close of a form, and the frame in which input is noted for Back: typed text or a picked file
 * asks before Back leaves the form (US-QS-15).
 */
function FormFrame(p: { form: FormAddress; children: ReactNode }) {
  const { form } = p;
  return (
    <>
      {form.notice ? (
        // The notice is a failed load (a plant that is not there): the one error tone, never amber (SG-COLOR-04).
        <Banner variant="error" className="mb-3">
          {form.notice}
        </Banner>
      ) : null}
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col"
        onInput={form.typed}
        onChange={form.typed}
      >
        {p.children}
      </div>
    </>
  );
}

/** The sheet "Pflanze anlegen" of the plants (US-QS-32, SG-SHEET-09): a lazy part, as the other layers of the area. */
function AddPlantLayer(props: AreaProps & { addPlant: NonNullable<AreaProps["addPlant"]> }) {
  return (
    <Suspense fallback={null}>
      <AddPlant
        lookup={props.addPlant.lookup}
        api={props.api}
        token={props.token}
        onCatalog={props.onSpeciesChoose}
        onMore={props.addPlant.onMore}
        species={props.addPlant.species}
        onCreated={props.addPlant.onCreated}
        onDismiss={props.addPlant.onDismiss}
        {...(props.addPlant.wish ? { wish: props.addPlant.wish } : {})}
      />
    </Suspense>
  );
}

/** The layer "Ansicht" of the plants, loaded with the plants (US-QS-19). */
const t = texts(table);

function GroupLayer(props: {
  group: PlantGroup;
  onGroup: (g: PlantGroup) => void;
  onManage: () => void;
}) {
  return (
    <Suspense fallback={null}>
      <PlantsViewLayer options={PLANT_GROUPS} label={t("plants.groups")} {...props} />
    </Suspense>
  );
}
