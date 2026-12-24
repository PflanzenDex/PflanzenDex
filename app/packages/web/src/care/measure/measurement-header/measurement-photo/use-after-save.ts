import { useCallback, useRef, useState } from "react";
import type { MeasurementRow } from "@pflanzendex/core";
import { newRepeatKey } from "../../../../shared/data";
import { measurementText } from "../../../shared/text";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { uploadPhoto } from "./photo-api";
import table from "./measurement-photo.de.json";

const t = texts(table);

/**
 * What follows a stored measurement, whether it came from a save or from "Änderung sichern" (US-WAC-05, US-WAC-06,
 * US-QS-03): the count of the saves of the view, the page's `onSaved`, the fact line, the optional photo and the
 * confirmation. The confirmation "Gesichert" comes only when the photo is stored as well; while it uploads `photoStatus`
 * says so, and a refused photo is `photoFailure` with the text of its code (P-10, DS-54). The confirmation keeps the number
 * of its save, so it never counts for a later save (US-QS-08).
 */
export function useAfterSave(props: {
  api: string;
  specimenId: string;
  invalidate: () => void;
  onSaved?: (() => void) | undefined;
}) {
  const { api, specimenId, invalidate, onSaved } = props;
  const [saves, setSaves] = useState(0);
  const [confirmation, setConfirmation] = useState<{ save: number; text: string } | null>(null);
  const [photoPending, setPhotoPending] = useState(false);
  const [photoFailure, setPhotoFailure] = useState<string | null>(null);
  const count = useRef(0);
  /** A new write clears the alert of the photo of the one before. */
  const begin = useCallback(() => setPhotoFailure(null), []);
  const finish = useCallback(
    async (row: MeasurementRow, photo: File | undefined, token: string): Promise<void> => {
      const text = measurementText(row);
      count.current += 1;
      const save = count.current;
      setSaves(save);
      onSaved?.();
      // The measurement is stored: the fact line shows it now, not only after a photo (US-WAC-06).
      invalidate();
      if (!photo) {
        setConfirmation({ save, text: t("saved", { measurement: text }) });
        return;
      }
      setPhotoPending(true);
      // A per-send key: the form resets after the measurement, so this form never repeats a lost photo answer (US-WAC-06).
      const p = await uploadPhoto(
        { api, token },
        specimenId,
        { file: photo, date: row.date },
        newRepeatKey(),
      );
      setPhotoPending(false);
      if (p.ok) setConfirmation({ save, text: t("saved", { measurement: text }) });
      else setPhotoFailure(t("savedPhotoFailed", { reason: refusalText(p.error) }));
      invalidate();
    },
    [api, specimenId, invalidate, onSaved],
  );
  const confirmed = confirmation !== null && confirmation.save === saves ? confirmation.text : null;
  const photoStatus = photoPending ? t("photoSaving") : null;
  return { begin, finish, saves, confirmed, photoStatus, photoFailure };
}
