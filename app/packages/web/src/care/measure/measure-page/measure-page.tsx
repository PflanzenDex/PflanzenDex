import { useCallback, useMemo, useRef, type ComponentProps } from "react";
import type { MeasurementView } from "@pflanzendex/core";
import { useGrowthMoments, useReadGrowthNote } from "@/achievements";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { FormSheet } from "@/shared/patterns/responsive/form-sheet/form-sheet";
import { useSay } from "@/shared/platform/announcer/use-say";
import { useInvalidate } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { MeasureForm } from "../measure-form/measure-form";
import { loadMeasurementView } from "../../shared/api/measurements-api";
import { MeasureHint, MeasurementHeader } from "../measurement-header/measurement-header";
import { MeasurePageSkeleton } from "./measure-page.skeleton";
import { HistoryLink } from "./history-link/history-link";
import { useSaveAnnouncement } from "./use-save-announcement";
import { useCloseWhenSaved } from "./use-close-when-saved";
import { useMeasureSend } from "../measurement-header/measurement-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./measure-page.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/** The loading text of the measure page (also its skeleton label). */
const LOADING = ui("loading");

/**
 * Measure (US-WAC-01): a modal sheet at full height (US-QS-32, SG-SHEET-02) with the plant's name as its first line, the one
 * fact line (last measurement, value and date) with the plain link "Verlauf ansehen", the hint "Was messen?" and the input form
 * with its top bar "Abbrechen" and "Messung sichern" (SG-SHEET-04). The sheet is one task and reads no history: the growth,
 * the curve and the readings are the page "Verlauf" of the plant, which the link opens (SG-SHEET-01, SG-NAV-04, F-0204).
 * A complete save closes the sheet onto the page below and is said through the shared live region (SG-FORM-06, issue 2838).
 * Every view says what to do next (P-09).
 */
type MeasurePageProps = {
  api: string;
  token: Token;
  specimen: { id: string; name: string };
  /** The close the person asks for (Abbrechen, Escape, a swipe, Back): the owner of the address leaves, or asks first. */
  onBack: () => void;
  /** The question "Eingabe verwerfen?" is up (SG-FORM-06). */
  asking?: boolean;
  /** The save is complete: the owner of the address closes the view and asks nothing. */
  onDone: () => void;
  /** A measurement was written and the view stays open, its photo refused: nothing is unsaved (US-QS-15). */
  onSaved?: () => void;
  /** "Foto" of the plant layer (US-QS-15, issue 2424): the form opens on its photo field and starts the picker once. */
  startWithPhoto?: boolean;
  /** The picker was started: the caller drops the request. */
  onPhotoStarted?: () => void;
};

type MeasuredProps = {
  view: MeasurementView;
  /**
   * The growth of the save just made, "N cm gewachsen seit <Datum>", or `null`: while the view is still open (its photo is on the way
   * or was refused) the line of the link shows it beside the link (US-QS-32).
   */
  growthSince: string | null;
  specimen: { id: string; name: string };
  send: ReturnType<typeof useMeasureSend>["send"];
  keep: ReturnType<typeof useMeasureSend>["keep"];
  photoStatus: string | null;
  /** The photo of the stored measurement is on its way. */
  uploading: boolean;
  /** A measurement that waits on the device says that it will be sent (US-QS-30). */
  waiting: string | null;
  photoFailure: string | null;
  dismissRefusal: () => void;
  valueRef: NonNullable<ComponentProps<typeof MeasureForm>["focusRef"]>;
  startWithPhoto: boolean;
  onPhotoStarted: (() => void) | undefined;
};

/**
 * The loaded page: the fact line with its link to the history, the hint and the form. A stored measurement shows in the fact
 * line, with its growth beside the link where there is one, and is said once through the shared live region; no card lies over the form
 * (SG-FEED-05, issue 1877).
 */
function MeasuredView(props: MeasuredProps) {
  const { view, specimen, send, keep, valueRef, photoStatus, photoFailure } = props;
  return (
    <>
      <MeasurementHeader
        view={view}
        growthSince={props.growthSince}
        action={<HistoryLink specimenId={specimen.id} />}
      />
      <MeasureHint view={view} />
      <MeasureForm
        unit="cm"
        signs={view.etiolationSigns}
        onSend={send}
        onKeep={keep}
        focusRef={valueRef}
        photoStatus={photoStatus ?? props.waiting}
        uploading={props.uploading}
        photoFailure={photoFailure}
        onDismissRefusal={props.dismissRefusal}
        startWithPhoto={props.startWithPhoto}
        {...(props.onPhotoStarted ? { onPhotoStarted: props.onPhotoStarted } : {})}
      />
    </>
  );
}

/** The content of the sheet: the plant's name, then the loaded page with its fact line, the hint and the form. */
function MeasureBody(props: MeasurePageProps) {
  const { api, token, specimen } = props;
  const key = useMemo(() => ["care", "measurements", specimen.id], [specimen.id]);
  const invalidate = useInvalidate(key);
  const valueRef = useRef<HTMLInputElement | null>(null);
  const load = useCallback(
    (t: string) => loadMeasurementView(api, t, specimen.id),
    [api, specimen.id],
  );
  const say = useSay();
  const { send, keep, saves, confirmed, photoStatus, waiting, photoFailure, dismissRefusal } =
    useMeasureSend({
      api,
      token,
      specimenId: specimen.id,
      name: specimen.name,
      invalidate,
      ...(props.onSaved ? { onSaved: props.onSaved } : {}),
    });
  const moments = useGrowthMoments(api, token, specimen.id);
  const readNote = useReadGrowthNote(api, token, specimen.id);
  // One announcement per save: the confirmation with its growth note (US-QS-08, issue 2323).
  const { growthSince } = useSaveAnnouncement({ saves, confirmed, moments, say, readNote });
  // After the announcement: a complete save closes the view (issue 2838).
  useCloseWhenSaved(confirmed !== null || waiting !== null, props.onDone);
  return (
    <Stack>
      {/* The object's name is the first line of the task (SG-HEAD-01). */}
      <p className="m-0 break-words font-semibold">{specimen.name}</p>
      <LoadFrame
        queryKey={key}
        token={token}
        load={load}
        loadingText={LOADING}
        loadingFallback={<MeasurePageSkeleton label={LOADING} />}
      >
        {(view) => (
          <MeasuredView
            view={view}
            growthSince={growthSince}
            specimen={specimen}
            send={send}
            keep={keep}
            photoStatus={photoStatus}
            uploading={photoStatus !== null}
            waiting={waiting}
            photoFailure={photoFailure}
            dismissRefusal={dismissRefusal}
            valueRef={valueRef}
            startWithPhoto={props.startWithPhoto === true}
            onPhotoStarted={props.onPhotoStarted}
          />
        )}
      </LoadFrame>
    </Stack>
  );
}

export function MeasurePage(props: MeasurePageProps) {
  return (
    <FormSheet title={ui("title")} onClose={props.onBack} asking={props.asking}>
      <MeasureBody {...props} />
    </FormSheet>
  );
}
