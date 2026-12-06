import { zodResolver } from "@hookform/resolvers/zod";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { useFieldForm } from "@/shared/ui/form";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import table from "../../repot.de.json";
import { PotForm, potSchema, type PotFields } from "./pot-form/pot-form";

const t = texts(table);

/** The sheet with the form of a new pot (`?sheet=new-pot`, a task with a clear end: fill in and save with "Topf sichern"). */
const NEW_POT_LAYER = "new-pot";

/**
 * The empty place of "Freie Töpfe" (issue 1970, F-0199, SG-STATE-01): one line and the tinted action "Topf erfassen", which opens
 * the sheet "Topf erfassen" above the plant's page, so the keeper never leaves the plant and "Umtopfen" shows the saved pot
 * (P-09, US-QS-32, SG-SHEET-01). "Abbrechen", Back and the close of the sheet keep what was typed (the form lives here, not in
 * the open sheet), so a misplaced tap loses nothing (SG-FORM-06); a save empties it and closes the sheet. A close without a
 * save returns the focus to "Topf erfassen" (the sheet does). A save tells the caller (`onSaved`): the list replaces this
 * empty place once it shows the pot, and the caller puts the focus on the label of the section then, because the button
 * the sheet gave the focus back to is gone by then (WCAG 2.4.3).
 */
export function NoFreePot(props: {
  access: PhotoAccess;
  specimenId: string;
  /** A pot was saved and the sheet closed: the caller decides where the focus goes once the list shows the pot. */
  onSaved: () => void;
}) {
  const layer = useLayer(NEW_POT_LAYER);
  const form = useFieldForm<PotFields>({
    resolver: zodResolver(potSchema),
    defaultValues: { name: "", diameterCm: "" },
  });
  const saved = () => {
    form.reset();
    layer.closeLayer();
    props.onSaved();
  };
  return (
    <>
      <EmptySection
        text={t("free.none")}
        action={{
          label: t("free.add"),
          onClick: (event) => layer.openLayer(event.currentTarget),
        }}
      />
      <LayerSheet id={NEW_POT_LAYER} title={t("potStep.title")}>
        <PotForm form={form} access={props.access} specimenId={props.specimenId} onSaved={saved} />
      </LayerSheet>
    </>
  );
}
