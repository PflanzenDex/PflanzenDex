import { useCallback } from "react";
import {
  appendKey,
  entityKey,
  releaseRepeatKey,
  todayLocal,
  SIGN_IN,
  type ApiError,
  useRepeatKey,
} from "../../../../shared/data";
import type { MeasurementRow } from "@pflanzendex/core";
import {
  correctMeasurement,
  recordMeasurement,
  type MeasurementInput,
} from "../../../shared/api/measurements-api";
import { measurementText } from "../../../shared/text";
import { describeConflict } from "@/shared/data/write-action/conflict/describe-saved";
import { useAfterSave } from "./use-after-save";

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
 * the fact line shows it at once; what follows (confirmation, photo, `saves`) is `useAfterSave`. The form resets either way,
 * because the measurement is stored; the next save clears the alert of a refused photo.
 * This hook does not announce the confirmation: `confirmed` is the confirmed text of the current save, and the page
 * announces it together with the growth note (`useSaveAnnouncement`, US-QS-08, issue 2323). The result shows in place, in
 * the fact line of the page (SG-FEED-01); no card repeats it (issue 1877).
 *
 * `keep` is "Änderung sichern" of the key-conflict banner (US-QS-03, #2460): the keeper's changed value and date go to the
 * saved measurement through `measurement.correct`, under a fresh key. It frees the key of the conflicted save when it
 * succeeds, and then follows the same steps as a save. A refusal comes back as the error and keeps the conflict.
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
  const after = useAfterSave({ api, specimenId, invalidate, onSaved });
  const { begin, finish } = after;
  const keys = useRepeatKey();
  const send = useCallback(
    async (input: MeasurementInput, photo?: File): Promise<ApiError | null> => {
      const tok = await token();
      if (!tok) return SIGN_IN;
      begin();
      const r = await keys.run(
        (key) => recordMeasurement({ api, token: tok }, specimenId, input, { key }),
        measureScope(specimenId),
      );
      if (!r.ok) return describeConflict(r.error, describeMeasurement);
      await finish(r.value, photo, tok);
      return null;
    },
    [api, token, specimenId, begin, finish, keys],
  );
  const keep = useCallback(
    async (
      saved: MeasurementRow,
      input: MeasurementInput,
      photo?: File,
    ): Promise<ApiError | null> => {
      const tok = await token();
      if (!tok) return SIGN_IN;
      begin();
      const r = await keys.run(
        (key) =>
          correctMeasurement(
            { api, token: tok },
            { specimenId, id: saved.id },
            { value: input.value, date: input.date ?? saved.date },
            { key },
          ),
        entityKey("specimen", specimenId, `correct:${saved.id}`),
      );
      if (!r.ok) return r.error;
      // The change is saved: the conflict of the save is settled, its key is free (US-QS-03).
      releaseRepeatKey(measureScope(specimenId));
      await finish(r.value, photo, tok);
      return null;
    },
    [api, token, specimenId, begin, finish, keys],
  );
  // Dismissing the conflict banner frees the key of the save, so the next save is a fresh write (US-QS-03).
  const dismissRefusal = useCallback(
    () => releaseRepeatKey(measureScope(specimenId)),
    [specimenId],
  );
  const { saves, confirmed, photoStatus, photoFailure } = after;
  return { send, keep, saves, confirmed, photoStatus, photoFailure, dismissRefusal };
}
