import { Suspense, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { UnsavedInputDialog, usePlantForm } from "@/collection";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { AddPlant } from "@/app/flows";
import { AreaHeader } from "./area-header/area-header";
import { useModeBar } from "./area-header/mode-bar";
import { useManage, usePlantGroup, useSpeciesSort, type SammlungView } from "../../sammlung-view";
import { ModeBody, type AreaProps } from "./wiring/area-modes/area-modes";
import { useCollectionFollowsCare } from "./wiring/collection-follows-care/collection-follows-care";
import { ownsHeader, useAreaView } from "./wiring/area-view/area-view";
import { CollectionModeSkeleton, WaitingBar } from "./collection-area.skeleton";
import type { FormAddress } from "@/collection";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * What the shown mode reports to the area: whether it is a full view with its own heading, and what its bar holds
 * (SG-HEAD-05, `useModeBar`). No mode reports a count: it stands in the heading of the list it counts, below the switch
 * (US-QS-32, issue 3070).
 */
function useHostState(view: SammlungView) {
  const [fullView, setFullView] = useState(false);
  const { bar, report } = useModeBar(view);
  const host = useMemo(() => ({ onFullView: setFullView, onActions: report }), [report]);
  return { fullView, bar, host };
}

/**
 * The destination "Sammlung" (US-QS-14): a switch between the plants (`collection`, with measuring from `care`), the
 * species (`pokedex`, one list ordered by name or by difficulty) and the wishlist (`wishlist`). The plants can be
 * grouped by care phase (`care`) or by location, and "Standorte verwalten" opens the locations and light zones (`light`)
 * as a view of its own with a way back. The app wires the modules (they do not know each other); every mode is a lazy
 * part that loads only when it is chosen. The measure view and the forms of a plant are full views with an address
 * (US-QS-15): Back closes them, a reload opens them again, and typed input is asked about before Back leaves it. A form
 * of the collection or the measure view replaces the title area, because it has its own heading and a way back. Every
 * mode is one screen (US-QS-19, issue 1029, US-QS-15): its content takes the free height and scrolls inside the frame.
 */
export function CollectionArea(props: AreaProps & { page?: ReactNode }) {
  const { page, ...area } = props;
  const areaView = useAreaView();
  const { view, choose, onPlant, onReference } = areaView;
  const { sort } = useSpeciesSort();
  const { group } = usePlantGroup();
  const manage = useManage();
  useCollectionFollowsCare();
  const plantForm = usePlantForm(area.api, area.token, view === "plants");
  const { form, measureOpen } = plantForm;
  const managing = !onPlant && view === "plants" && manage.open;
  const { fullView, bar, host } = useHostState(view);
  const own = ownsHeader({ ...areaView, fullView, managing });
  // The page of the light requirement is a page of the locations: until it is there, their skeleton stands for it.
  const shape = { view, sort, group, managing: managing || onReference };
  return (
    <LayerHost className="min-h-0" page={page}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <AreaHeader
          view={view}
          onChoose={choose}
          bar={bar}
          bare={own}
          body={
            <FormFrame form={form}>
              <Suspense fallback={<Waiting report={host.onActions} shape={shape} />}>
                <ModeBody
                  {...area}
                  view={view}
                  group={group}
                  managing={managing}
                  onReference={onReference}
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
          }
        />
      </div>
      {view === "plants" && !onPlant && area.addPlant ? (
        <AddPlantLayer {...area} addPlant={area.addPlant} />
      ) : null}
      <UnsavedInputDialog open={form.asking} onKeep={form.keepEditing} onDiscard={form.discard} />
    </LayerHost>
  );
}

/** What stands for a mode until its code is there: the waiting bar and the skeleton of its shape. */
function Waiting(props: {
  report: ComponentProps<typeof WaitingBar>["report"];
  shape: ComponentProps<typeof CollectionModeSkeleton>["shape"];
}) {
  return (
    <>
      <WaitingBar report={props.report} />
      <CollectionModeSkeleton shape={props.shape} />
    </>
  );
}

/** The notice of the last close of a form, above the mode. The forms report their changed state through `FormGuard` (issue 3064). */
function FormFrame(p: { form: FormAddress; children: ReactNode }) {
  const { form } = p;
  return (
    <Stack fill>
      {form.notice ? (
        // The notice is a failed load (a plant that is not there): the one error tone, never amber (SG-COLOR-04).
        <Banner variant="error">{form.notice}</Banner>
      ) : null}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{p.children}</div>
    </Stack>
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
        species={props.addPlant.species}
        onCreated={props.addPlant.onCreated}
        onDismiss={props.addPlant.onDismiss}
        {...(props.addPlant.wish ? { wish: props.addPlant.wish } : {})}
      />
    </Suspense>
  );
}
