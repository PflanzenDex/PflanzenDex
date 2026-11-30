import { useCallback, useRef, useState } from "react";
import {
  appendKey,
  releaseRepeatKey,
  todayLocal,
  SIGN_IN,
  type ApiError,
  useRepeatKey,
  newRepeatKey,
} from "../../../../shared/data";
import type { MeasurementRow } from "@pflanzendex/core";
import { recordMeasurement, type MeasurementInput } from "../../../shared/api/measurements-api";
import { measurementText } from "../../../shared/text";
import { refusalText } from "@/shared/lib/error-text";
import { describeConflict } from "@/shared/data/write-action/conflict/describe-saved";
import { texts } from "@/shared/lib/text-rules/texts";
import { uploadPhoto } from "./photo-api";
import table from "./measurement-photo.de.json";

const t = texts(table);

/** The keeper's words for a measurement that a key conflict saved, e.g. "12 cm am 22.11.2026" (US-QS-03). */
const describeMeasurement = (saved: unknown): string => measurementText(saved as MeasurementRow);

/**
 * The repeat-guard key of a save: an append (a measurement is added to the plant), the operation and the local day, the
 * values are the body (US-QS-03).
 */
const measureScope = (specimenId: string) =>
  appendKey("specimen", specimenId, `measure:${todayLocal()}`);

/**
 * Saves a measurement and then its optional photo (US-WAC-01, US-WAC-05, US-WAC-06). The measurement is written first and
 * the fact line shows it at once. The confirmation "Gesichert" comes only when the photo is stored as well: while it
 * uploads, `photoStatus` says so. A refused photo is `photoFailure`, an alert in the form that names the measurement as kept
 * and the photo as not, with the text of its code (US-QS-32, P-10, DS-54): no toast. The form resets either way, because
 * the measurement is stored; the next save clears the alert.
 * This hook does not announce the confirmation: `confirmed` is the confirmed text of the current save (`null` while the
 * photo is stored, and after a refused photo), and the page announces it together with the growth note
 * (`useSaveAnnouncement`, US-QS-08, issue 2323). `saved` is the saved measurement's text, `null` before the first save
 * of this view; `saves` counts the saves of this view, so the growth note of a save closes again at the next save
 * (issue 1644).
 */
export function useMeasureSend(props: {
  api: string;
  token: () => Promise<string | undefined>;
  specimenId: string;
  invalidate: () => void;
  /** Called after the measurement was written (US-QS-15: the page then knows its input is saved). */
  onSaved?: () => void;
}) {
  const { api, token, specimenId, invalidate, onSaved } = props;
  const [saved, setSaved] = useState<string | null>(null);
  const [saves, setSaves] = useState(0);
  // The confirmation keeps the number of its save, so a confirmation never counts for a later save (US-QS-08).
  const [confirmation, setConfirmation] = useState<{ save: number; text: string } | null>(null);
  const [photoPending, setPhotoPending] = useState(false);
  const [photoFailure, setPhotoFailure] = useState<string | null>(null);
  const keys = useRepeatKey();
  const count = useRef(0);
  const send = useCallback(
    async (input: MeasurementInput, photo?: File): Promise<ApiError | null> => {
      const tok = await token();
      if (!tok) return SIGN_IN;
      setPhotoFailure(null);
      const r = await keys.run(
        (key) => recordMeasurement({ api, token: tok }, specimenId, input, { key }),
        measureScope(specimenId),
      );
      if (!r.ok) return describeConflict(r.error, describeMeasurement);
      const text = measurementText(r.value);
      count.current += 1;
      const save = count.current;
      setSaved(text);
      setSaves(save);
      onSaved?.();
      // The measurement is stored: the fact line shows it now, not only after a photo (US-WAC-06).
      invalidate();
      if (!photo) {
        setConfirmation({ save, text: t("saved", { measurement: text }) });
        return null;
      }
      setPhotoPending(true);
      // A per-send key: the form resets after the measurement, so this form never repeats a lost photo answer (US-WAC-06).
      const p = await uploadPhoto(
        { api, token: tok },
        specimenId,
        { file: photo, date: r.value.date },
        newRepeatKey(),
      );
      setPhotoPending(false);
      if (p.ok) setConfirmation({ save, text: t("saved", { measurement: text }) });
      else setPhotoFailure(t("savedPhotoFailed", { reason: refusalText(p.error) }));
      invalidate();
      return null;
    },
    [api, token, specimenId, invalidate, onSaved, keys],
  );
  // Dismissing the conflict banner frees the key of the save, so the next save is a fresh write (US-QS-03).
  const dismissRefusal = useCallback(
    () => releaseRepeatKey(measureScope(specimenId)),
    [specimenId],
  );
  const confirmed = confirmation !== null && confirmation.save === saves ? confirmation.text : null;
  const photoStatus = photoPending ? t("photoSaving") : null;
  return { send, saved, saves, confirmed, photoStatus, photoFailure, dismissRefusal };
}
