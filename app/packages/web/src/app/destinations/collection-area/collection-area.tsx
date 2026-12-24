import { Suspense, useMemo, useState, type ReactNode } from "react";
import { UnsavedInputDialog, usePlantForm } from "@/collection";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { AddPlant } from "@/app/flows";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { AreaHeader } from "./area-header/area-header";
import { useManage, usePlantGroup, useSpeciesSort, type SammlungView } from "../../sammlung-view";
import { ModeBody, type AreaProps } from "./wiring/area-modes/area-modes";
import { useCollectionFollowsCare } from "./wiring/collection-follows-care/collection-follows-care";
import { ownsHeader, useAreaView } from "./wiring/area-view/area-view";
import { CollectionModeSkeleton } from "./collection-area.skeleton";
import type { FormAddress } from "@/collection";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/** The arrangements that pick a part of a mode with its own count, as values (FR-QG-12), the same names as the skeleton uses. */
const SORT = { difficulty: "difficulty" } as const;
const GROUP = { phase: "phase" } as const;

/** The identity of the shown mode: the view with the arrangement that picks one of its parts (the plants by group, the species by sort). */
function modeKey(p: { view: SammlungView; sort: string; group: string; managing: boolean }) {
  if (p.managing) return "light";
  // The plants by location and all plants are one part (one count); the care phases and the comparison are parts of their own.
  if (p.view === "plants") return p.group === GROUP.phase ? "plants-phase" : "plants";
  if (p.view === "species") return p.sort === SORT.difficulty ? "species-difficulty" : "species";
  return p.view;
}

/** What the shown mode told about its count line: the text, and whether the mode has an outcome (US-QS-32, SG-STATE-02). */
type CaptionState = { of: string; text: string | null; settled: boolean };
const UNSETTLED = (of: string): CaptionState => ({ of, text: null, settled: false });

/**
 * What the shown mode reports to the area: its caption, whether it is a full view with its own heading and the trailing
 * actions of its bar (the plants and the wishlist, SG-HEAD-05). The actions belong to the mode that reported them: a mode
 * that is still on its way to the screen must not show those of the one before it, so another mode starts without any.
 *
 * The count line is reported by the mode in two ways: `onCaption(text)` is the count, `onSettled()` says that the mode has an
 * outcome without one (an empty wishlist, a failed load). `onCaption(null)` takes the count back, as the mode does when its
 * list goes away. The header keeps an empty line of the count's height only while the mode has none of them (SG-STATE-02),
 * so a count that arrives does not push the list and a mode without a count leaves no blank band (US-QS-32, issue 1910).
 * `key` names the mode: a report of a mode that was shown before carries its key and is dropped, so it can neither show its
 * count nor its outcome for the mode now shown, and the new mode starts without an outcome at once, in the same render.
 */
function useHostState(view: SammlungView, key: string) {
  const [caption, setCaption] = useState<CaptionState>(() => UNSETTLED(key));
  const [fullView, setFullView] = useState(false);
  const [actions, setActions] = useState<PageActions | null>(null);
  const [actionsOf, setActionsOf] = useState(view);
  if (actionsOf !== view) {
    setActionsOf(view);
    setActions(null);
  }
  if (caption.of !== key) setCaption(UNSETTLED(key));
  const host = useMemo(
    () => ({
      onCaption: (text: string | null) =>
        setCaption((prev) => (prev.of === key ? { of: key, text, settled: text !== null } : prev)),
      onSettled: () =>
        setCaption((prev) => (prev.of !== key || prev.settled ? prev : { ...prev, settled: true })),
      onFullView: setFullView,
      onActions: setActions,
    }),
    [key],
  );
  const shown = caption.of === key ? caption : UNSETTLED(key);
  return { caption: shown.text, settled: shown.settled, fullView, actions, host };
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
  const { view, choose, onPlant, onWish, onDevice, onArchive } = useAreaView();
  const { sort } = useSpeciesSort();
  const { group } = usePlantGroup();
  const manage = useManage();
  useCollectionFollowsCare();
  const plantForm = usePlantForm(area.api, area.token, view === "plants");
  const { form, measureOpen } = plantForm;
  const managing = !onPlant && view === "plants" && manage.open;
  const { caption, settled, fullView, actions, host } = useHostState(
    view,
    modeKey({ view, sort, group, managing }),
  );
  const own = ownsHeader({ view, onPlant, onWish, onDevice, onArchive, fullView, managing });
  return (
    <LayerHost className="min-h-0" page={page}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <AreaHeader
          view={view}
          caption={caption}
          settled={settled}
          onChoose={choose}
          actions={actions}
          bare={own}
          body={
            <FormFrame form={form}>
              <Suspense
                fallback={<CollectionModeSkeleton shape={{ view, sort, group, managing }} />}
              >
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
