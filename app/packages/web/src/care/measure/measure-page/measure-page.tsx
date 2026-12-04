import { useCallback, useMemo, useRef, type ComponentProps } from "react";
import type { MeasurementView } from "@pflanzendex/core";
import { growthNoteText, useGrowthMoments } from "@/achievements";
import { useSearchParams } from "react-router";
import { LayerOpener } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { FormSheet } from "@/shared/patterns/responsive/form-sheet/form-sheet";
import { useSay } from "@/shared/platform/announcer/use-say";
import { useInvalidate } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { MeasureForm } from "../measure-form/measure-form";
import { loadMeasurementView } from "../../shared/api/measurements-api";
import { MeasurementHeader } from "../measurement-header/measurement-header";
import { MeasurePageSkeleton } from "./measure-page.skeleton";
import { CourseLayer } from "./course-layer/course-layer";
import { GrowthNoteLayer } from "./growth-note-layer/growth-note-layer";
import { useSaveAnnouncement } from "./growth-note-layer/use-save-announcement";
import { useMeasureSend } from "../measurement-header/measurement-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./measure-page.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/** The loading text of the measure page (also its skeleton label). */
const LOADING = "Messungen werden geladen …";

/**
 * Measure (US-WAC-01): a modal sheet at full height (US-QS-32, SG-SHEET-02) with the plant's name as its first line, the one
 * fact line (last measurement, value and date) with the link "Messverlauf (n)", and the input form with its top bar "Abbrechen" and
 * "Messung sichern" (SG-SHEET-04). The facts and the course of the specimen live in the layer "Messverlauf" (US-QS-15), which
 * takes the place of the sheet while it is open (SG-SHEET-03). Every view says what to do next (P-09).
 */
/** `onSaved` is called after a measurement was written; the sheet stays open (US-QS-15). */
type MeasurePageProps = {
  api: string;
  token: Token;
  specimen: { id: string; name: string };
  /** The close the person asks for (Abbrechen, Escape, a swipe, Back): the owner of the address leaves, or asks first. */
  onBack: () => void;
  /** The question "Eingabe verwerfen?" is up (SG-FORM-06). */
  asking?: boolean;
  onSaved?: () => void;
  /** "Foto" of the plant layer (US-QS-15, issue 2424): the form opens on its photo field and starts the picker once. */
  startWithPhoto?: boolean;
  /** The picker was started: the caller drops the request. */
  onPhotoStarted?: () => void;
};

type MeasuredProps = {
  view: MeasurementView;
  api: string;
  token: Token;
  specimen: { id: string; name: string };
  course: string;
  moments: ReturnType<typeof useGrowthMoments>;
  justSaved: boolean;
  saves: number;
  send: ReturnType<typeof useMeasureSend>["send"];
  photoStatus: string | null;
  photoFailure: string | null;
  dismissRefusal: () => void;
  valueRef: NonNullable<ComponentProps<typeof MeasureForm>["focusRef"]>;
  invalidate: () => void;
  startWithPhoto: boolean;
  onPhotoStarted: (() => void) | undefined;
};

/** The loaded page: the fact line, the form under the growth note and the course layer (issue 1644, US-ACH-05). */
function MeasuredView(props: MeasuredProps) {
  const {
    view,
    api,
    token,
    specimen,
    course,
    moments,
    justSaved,
    saves,
    send,
    valueRef,
    photoStatus,
    photoFailure,
  } = props;
  return (
    <>
      <MeasurementHeader
        view={view}
        action={
          <LayerOpener id={course}>{ui("course", { count: view.measurements.length })}</LayerOpener>
        }
      />
      <GrowthNoteLayer note={growthNoteText({ moments, justSaved })} saves={saves}>
        <MeasureForm
          unit="cm"
          signs={view.etiolationSigns}
          onSend={send}
          focusRef={valueRef}
          photoStatus={photoStatus}
          photoFailure={photoFailure}
          onDismissRefusal={props.dismissRefusal}
          startWithPhoto={props.startWithPhoto}
          {...(props.onPhotoStarted ? { onPhotoStarted: props.onPhotoStarted } : {})}
        />
      </GrowthNoteLayer>
      <CourseLayer
        id={course}
        name={specimen.name}
        view={view}
        photo={{ api, token, specimenId: specimen.id }}
        records={moments?.records}
        onPhotoSaved={props.invalidate}
      />
    </>
  );
}

/**
 * The course layer takes the place of the sheet while it is open; the form keeps what was typed (SG-SHEET-03). Any other
 * address that passes by (a Back that is held, US-QS-15) leaves the sheet where it is, so its question stays above it.
 */
function useCourseOpen(course: string): boolean {
  return useSearchParams()[0].get("sheet") === course;
}

/** The content of the sheet: the plant's name, then the loaded page with its fact line, the form and the course layer. */
function MeasureBody(props: MeasurePageProps & { course: string }) {
  const { api, token, specimen, course } = props;
  const key = useMemo(() => ["care", "measurements", specimen.id], [specimen.id]);
  const invalidate = useInvalidate(key);
  const valueRef = useRef<HTMLInputElement | null>(null);
  const load = useCallback(
    (t: string) => loadMeasurementView(api, t, specimen.id),
    [api, specimen.id],
  );
  const say = useSay();
  const { send, saved, saves, confirmed, photoStatus, photoFailure, dismissRefusal } =
    useMeasureSend({
      api,
      token,
      specimenId: specimen.id,
      invalidate,
      ...(props.onSaved ? { onSaved: props.onSaved } : {}),
    });
  const moments = useGrowthMoments(api, token, specimen.id);
  // One announcement per save: the confirmation with its growth note (US-QS-08, issue 2323).
  useSaveAnnouncement({ saves, confirmed, moments, say });
  return (
    <div className="flex min-w-0 flex-col gap-3">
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
            api={api}
            token={token}
            specimen={specimen}
            course={course}
            moments={moments}
            justSaved={Boolean(saved)}
            saves={saves}
            send={send}
            photoStatus={photoStatus}
            photoFailure={photoFailure}
            dismissRefusal={dismissRefusal}
            valueRef={valueRef}
            invalidate={invalidate}
            startWithPhoto={props.startWithPhoto === true}
            onPhotoStarted={props.onPhotoStarted}
          />
        )}
      </LoadFrame>
    </div>
  );
}

export function MeasurePage(props: MeasurePageProps) {
  const course = `verlauf-${props.specimen.id}`;
  return (
    <FormSheet
      title={ui("title")}
      onClose={props.onBack}
      asking={props.asking}
      hidden={useCourseOpen(course)}
    >
      <MeasureBody {...props} course={course} />
    </FormSheet>
  );
}
