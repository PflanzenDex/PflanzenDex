import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { useRequest, type ApiError, type Request } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { Button } from "@/shared/ui/button";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { Quiet, ErrorNotice } from "../../../../specimens/cards/parts/parts";
import { notesKey, useNotes } from "../../../../specimens/hooks/use-notes";
import { loadSpecimenNotes, type SpecimenNotes } from "../../../../specimens/model/specimens-api";
import { NotesForm } from "./notes-form/notes-form";
import table from "./plant-notes.de.json";

const t = texts(table);

/** The sheet with the form of the private notes of one plant (`?sheet=notes-<id>`, US-BES-18, US-QS-23, US-QS-32). */
export const notesLayerId = (specimenId: string): string => `notes-${specimenId}`;

/**
 * The row "Notizen" of the overview. It pushes the notes as a page of their own (`?page=notes`, US-QS-32, SG-NAV-04): a row that
 * opens a page is a neutral row with the chevron, not a button (SG-BTN-01, SG-COLOR-02, SG-TOUCH-02). The page names the plant's
 * page it was opened from, so its chevron and system Back return to the plant (SG-NAV-05). Stands in a `GroupedList`.
 */
export function NotesRow() {
  const { pathname, search } = useLocation();
  const next = new URLSearchParams(search);
  next.set(PLANT_SUBPAGE_PARAM, "notes");
  return (
    <GroupedRow
      to={`${pathname}?${next}`}
      linkState={pushedFrom(pathname)}
      title={t("open.text")}
    />
  );
}

/**
 * What the page shows while reading: the whole note, which may scroll inside the layer (US-QS-15), or, without a note, the
 * empty section: one line and the one tinted action that writes the first note (SG-STATE-01, P-09). The filled action of the
 * bar is left out then (`NotesPage`), so the action is not shown twice.
 */
function NotesText(props: { notes: string | null; onWrite: () => void }) {
  if (props.notes === null)
    return (
      <EmptySection
        text={t("layer.empty")}
        action={{ label: t("layer.write"), onClick: props.onWrite }}
      />
    );
  return <p className="max-w-full whitespace-pre-line break-words">{props.notes}</p>;
}

/** A read that failed says so and offers a retry (P-10). */
function NotesFailed(props: { error: ApiError; onRetry: () => void }) {
  return (
    <ErrorNotice>
      <p>{t("layer.failed")}</p>
      <p>{refusalText(props.error)}</p>
      <Button type="button" variant="tinted" onClick={props.onRetry}>
        {t("layer.retry")}
      </Button>
    </ErrorNotice>
  );
}

/** The first read of the notes: its loading status, which holds once shown (US-QS-14, D5, issue 1772), and its failure. */
function NotesRead(props: { loading: boolean; request: Request<SpecimenNotes> }) {
  const { loading, request } = props;
  if (loading)
    return (
      <DelayedSkeleton>
        <p role="status" className="text-muted-foreground">
          {t("layer.loading")}
        </p>
      </DelayedSkeleton>
    );
  if (request.status === "error" && request.error)
    return <NotesFailed error={request.error} onRetry={request.retry} />;
  return null;
}

/**
 * The first note is written from the empty section, whose button leaves with the empty section once the note is saved. The focus
 * then goes to the bar's "Notiz bearbeiten", the control that now holds the place of the writer (WCAG 2.4.3): after the sheet
 * has closed and the note shows; a cancelled write leaves the flag until a note is there, which only this path writes.
 */
function useFocusEditAfterFirstNote(notes: string | null, formOpen: boolean, layerId: string) {
  const pending = useRef(false);
  useEffect(() => {
    if (formOpen || !pending.current || notes === null) return;
    pending.current = false;
    document.getElementById(layerOpenerId(layerId))?.focus();
  }, [notes, formOpen, layerId]);
  return pending;
}

/**
 * The private notes of a plant as a page of their own (US-BES-18, US-QS-32, SG-NAV-04): the overview stays short and the notes
 * are read only while this page is open. The one filled action "Notiz bearbeiten" stands in the bar (without a note the empty section
 * has "Notiz schreiben" instead) and opens the form as a sheet over the page (SG-SHEET-01, SG-SHEET-03); a save closes the sheet where the saved text shows
 * (SG-FEED-01), and the chevron goes back to the plant.
 */
export function NotesPage(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  back: { label: string; onBack: () => void };
}) {
  const { card, access } = props;
  const { saving, send } = useNotes(access, card);
  const form = useLayer(notesLayerId(card.id));
  const request = useRequest<SpecimenNotes>({
    queryKey: notesKey(card.id),
    token: access.token,
    load: (token) => loadSpecimenNotes(access.api, token, card.id),
    fresh: true,
  });
  // The first read holds its status once shown (D5): the notes and the actions it replaces wait for the hold too.
  const loading = useHeldLoader(request.status === "pending");
  const ready = request.status === "ready" && !loading;
  const notes = ready ? (request.value?.notes ?? null) : null;
  const focusEdit = useFocusEditAfterFirstNote(notes, form.open, notesLayerId(card.id));
  const writeFirst = () => {
    focusEdit.current = true;
    form.openLayer();
  };
  // Without a note the empty section holds the one action; with one the bar holds the filled "Notiz bearbeiten" (SG-STATE-01).
  const action =
    ready && notes !== null ? (
      <Button
        id={layerOpenerId(notesLayerId(card.id))}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={form.open}
        onClick={(event) => form.openLayer(event.currentTarget)}
      >
        {t("layer.edit")}
      </Button>
    ) : undefined;
  return (
    <FullView
      title={t("layer.title")}
      back={props.back}
      {...(action ? { actions: [action] as const } : {})}
    >
      {/* Body size (SG-TYPE-02): the note is the keeper's own text and the page is rebuilt here, so no Subheadline. */}
      <div className="grid gap-3 text-base">
        <Quiet>{t("layer.hint", { name: card.name })}</Quiet>
        <NotesRead loading={loading} request={request} />
        {ready ? <NotesText notes={notes} onWrite={writeFirst} /> : null}
      </div>
      <LayerSheet id={notesLayerId(card.id)} title={t("form.title")} editsStored>
        {ready ? (
          <NotesForm
            notes={notes}
            send={send}
            onSaved={form.closeLayer}
            onCancel={form.closeLayer}
            pending={saving}
          />
        ) : null}
      </LayerSheet>
    </FullView>
  );
}
