import { useLocation, useNavigate } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { useRequest, type ApiError, type Request } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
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
 * The button "Notizen" of the overview. It pushes the notes as a page of their own (`?page=notes`, US-QS-32, SG-NAV-04): the
 * chevron of that page and system Back return to the plant.
 */
export function NotesButton(props: { card: SpecimenCard }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return (
    <Button
      type="button"
      variant="plain"
      aria-label={t("open.label", { name: props.card.name })}
      onClick={() => {
        const next = new URLSearchParams(search);
        next.set(PLANT_SUBPAGE_PARAM, "notes");
        // The page names the plant's page it was opened from, so its chevron goes back to it with one step (SG-NAV-05).
        void navigate({ pathname, search: `?${next}` }, { state: pushedFrom(pathname) });
      }}
    >
      {t("open.text")}
    </Button>
  );
}

/** What the layer shows while reading: the whole note, which may scroll inside the layer (US-QS-15), or what to do (P-09). */
function NotesText(props: { notes: string | null }) {
  if (props.notes === null) return <p className="text-muted-foreground">{t("layer.empty")}</p>;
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
 * The private notes of a plant as a page of their own (US-BES-18, US-QS-32, SG-NAV-04): the overview stays short and the notes
 * are read only while this page is open. The one filled action "Notiz schreiben" or "Notiz bearbeiten" stands in the bar and
 * opens the form as a sheet over the page (SG-SHEET-01, SG-SHEET-03); a save closes the sheet where the saved text shows
 * (SG-FEED-01), and the chevron goes back to the plant.
 */
export function NotesPage(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  back: { label: string; onBack: () => void };
}) {
  const { card, access } = props;
  const { message, saving, send, setMessage } = useNotes(access, card);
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
  const action = ready ? (
    <Button
      id={layerOpenerId(notesLayerId(card.id))}
      type="button"
      aria-haspopup="dialog"
      aria-expanded={form.open}
      onClick={(event) => {
        setMessage(null);
        form.openLayer(event.currentTarget);
      }}
    >
      {notes !== null ? t("layer.edit") : t("layer.write")}
    </Button>
  ) : undefined;
  return (
    <FullView
      title={t("layer.title")}
      back={props.back}
      {...(action ? { actions: [action] as const } : {})}
    >
      <div className="grid gap-3 text-sm">
        <Quiet>{t("layer.hint", { name: card.name })}</Quiet>
        <NotesRead loading={loading} request={request} />
        {ready ? <NotesText notes={notes} /> : null}
        {message !== null ? <p role="status">{message}</p> : null}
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
