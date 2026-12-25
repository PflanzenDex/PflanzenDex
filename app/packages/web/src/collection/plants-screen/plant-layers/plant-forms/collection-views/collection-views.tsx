import { type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useLocation } from "react-router";
import type { Props } from "../../../../collection-page/collection-props";
import type { Loaded } from "../../../../specimens/hooks/use-collection";
import { RepotForm } from "../../../../markers/repot/repot-form/repot-form";
import { MarkerForm } from "../../../../markers/marker/marker-form/marker-form";
import { CatchDateForm } from "../../../../markers/catch-date/catch-date-field/catch-date-field";
import { LightZoneForm } from "../../../../markers/locate/light-zone-form/light-zone-form";
import { PlantsScreen } from "../../../plants-screen";
import { ArchivePage } from "../../../../archived/archive-page/archive-page";
import { useListActions, type ListActions } from "../../../../specimens/hooks/use-list-actions";
import type { CardPages } from "../../../../specimens/cards/use-card-pages";
import type { FormAddress } from "../address/form-address";
import { FormGuard } from "../form-guard/form-guard";
import { usePlantPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { ARCHIVE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { ZonePlantsPage } from "../../../../insights/zone-plants-page/zone-plants-page";
import { useZoneList } from "../../../../insights/zone-plants-page/use-zone-list";

/**
 * A close of a form by its own control goes through the address: with unsaved input it asks first (US-QS-15). The state
 * setter keeps its shape, so the form's state type stays as it is.
 */
export function closeThrough<T>(
  set: Dispatch<SetStateAction<T | null>>,
  requestLeave: () => void,
): Dispatch<SetStateAction<T | null>> {
  return (next) => {
    if (next === null) requestLeave();
    else set(next);
  };
}

/** The open form of a plant that keeps its own state, or nothing (US-BES-03, US-BES-04, US-BES-11, US-LIC-02). */
function OpenForm(p: { actions: ListActions; form: FormAddress }): ReactNode {
  const { potted, marked, caught, zoned } = p.actions;
  const { form } = p;
  if (potted.open)
    return (
      <RepotForm
        state={{
          ...potted,
          open: potted.open,
          setOpen: closeThrough(potted.setOpen, form.requestLeave),
          asking: form.asking,
        }}
      />
    );
  if (marked.open) {
    return (
      <MarkerForm
        name={marked.open.name}
        speciesName={marked.open.speciesName}
        scientific={marked.open.speciesLatinName}
        marker={marked.open.marker}
        speciesTaken={marked.speciesTaken}
        onSend={marked.send}
        onCancel={form.requestLeave}
        asking={form.asking}
      />
    );
  }
  if (caught.open)
    return (
      <CatchDateForm
        state={{
          ...caught,
          open: caught.open,
          setOpen: closeThrough(caught.setOpen, form.requestLeave),
        }}
        asking={form.asking}
      />
    );
  if (zoned.open)
    return (
      <LightZoneForm
        state={{
          ...zoned,
          open: zoned.open,
          setOpen: closeThrough(zoned.setOpen, form.requestLeave),
        }}
        asking={form.asking}
      />
    );
  return null;
}

/**
 * The list, and above it the form of a plant as a modal sheet at full height (US-QS-32, SG-SHEET-02): the list stays behind
 * it, so a form that is still being read (a reload at its address) shows no loader. Creating a plant is the sheet
 * "Pflanze anlegen" of the app (SG-SHEET-09).
 */
export function Views(p: {
  data: Loaded;
  plants: CardPages;
  actions: ListActions;
  form: FormAddress;
  props: Props;
}) {
  const { data, props, form } = p;
  return (
    <>
      <List
        data={data}
        plants={p.plants}
        actions={p.actions}
        props={props}
        formOpen={form.kind !== null || hasOpenForm(p.actions)}
      />
      {hasOpenForm(p.actions) ? (
        <FormGuard form={form}>
          <OpenForm actions={p.actions} form={form} />
        </FormGuard>
      ) : null}
    </>
  );
}

const hasOpenForm = (a: ListActions): boolean =>
  Boolean(a.potted.open || a.marked.open || a.caught.open || a.zoned.open);

function List(p: {
  data: Loaded;
  plants: CardPages;
  actions: ListActions;
  props: Props;
  formOpen: boolean;
}) {
  const { data, plants } = p;
  const { api, token } = p.props;
  const { handlers } = useListActions(api, token, p.actions, plants.cards);
  // The address names the plant whose page shows in place of the list (FX-41.2).
  const plantId = usePlantPageId();
  // ... or the list of the plants behind a row of the sheet "Lichtzonen" (US-LIC-05), or the archive (US-BES-07), each of which
  // shows in place of the plants.
  const zoneList = useZoneList();
  const archiveShown = useLocation().pathname === ARCHIVE_PATH;
  if (zoneList !== null && plantId === null)
    return <ZonePlantsPage id={zoneList} distribution={data.distribution} />;
  if (archiveShown)
    return (
      <ArchivePage
        entries={data.archived}
        held={p.actions.archived.restoredHeld}
        refusals={p.actions.archived.refusals}
        access={{ api, token }}
        onUndo={handlers.onUndoRestore}
      />
    );
  return (
    <>
      <PlantsScreen
        cards={plants.cards}
        plants={plants}
        summary={data.summary}
        distribution={data.distribution}
        archived={data.archived}
        onSpeciesChoose={p.props.onAdd ?? p.props.onSpeciesChoose}
        onManage={p.props.onManage ?? p.props.onSpeciesChoose}
        embedded={p.props.host !== undefined}
        {...(p.props.host?.onActions ? { onBarActions: p.props.host.onActions } : {})}
        photoAccess={{ api, token }}
        {...(p.props.groupBy ? { groupBy: p.props.groupBy } : {})}
        formOpen={p.formOpen}
        {...(plantId !== null ? { plantId } : {})}
        slots={p.props.plantSlots}
        locations={data.locations}
        held={p.actions.archived.held}
        onUndoArchive={(card) => void p.actions.archived.undo(card)}
        restoredHeld={p.actions.archived.restoredHeld}
        refusals={p.actions.archived.refusals}
        markUndo={p.actions.marked.undo}
        {...handlers}
        {...(p.props.onMeasure ? { onMeasure: p.props.onMeasure } : {})}
      />
    </>
  );
}
