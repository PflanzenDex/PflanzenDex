import { useCallback, useState } from "react";
import type { MeasurementRow } from "@pflanzendex/core";
import {
  entityKey,
  SIGN_IN,
  useRepeatKey,
  type ApiError,
  type KeyScope,
  type Response,
  type WriteOptions,
} from "@/shared/data";
import {
  correctMeasurement,
  deleteMeasurement,
  restoreMeasurement,
  type MeasurementCorrection,
} from "../../../shared/api/measurements-api";

type Token = () => Promise<string | undefined>;
type Access = { api: string; token: string };

/**
 * The three writes of one reading (US-WAC-08): the correction of its value and date, its deletion and the restore of a deleted
 * one. Each runs under its own repeat-guard key per reading (US-QS-03): a lost answer is retried with the same key, so a
 * second tap never writes twice. `onOk` gets the answer and runs before the list reloads, so a deleted row is held in its
 * place first (SG-FEED-03) and the reload never shows the list without it. A write returns the refusal, or `null` (P-10).
 */
export function useReadingWrites(
  api: string,
  token: Token,
  specimenId: string,
  onDone: () => void,
) {
  const [busy, setBusy] = useState(false);
  const keys = useRepeatKey();
  const run = useCallback(
    async (
      write: (access: Access, opts: WriteOptions) => Promise<Response<MeasurementRow>>,
      scope: KeyScope,
      onOk?: (answer: MeasurementRow) => void,
    ): Promise<ApiError | null> => {
      const current = await token();
      if (!current) return SIGN_IN;
      setBusy(true);
      const r = await keys.run((key) => write({ api, token: current }, { key }), scope);
      setBusy(false);
      if (!r.ok) return r.error;
      onOk?.(r.value);
      onDone();
      return null;
    },
    [api, token, onDone, keys],
  );
  const scope = (action: string, id: string) =>
    entityKey("specimen", specimenId, `${action}:${id}`);
  return {
    busy,
    correct: (
      row: MeasurementRow,
      input: MeasurementCorrection,
      onOk?: (answer: MeasurementRow) => void,
    ) =>
      run(
        (access, opts) => correctMeasurement(access, { specimenId, id: row.id }, input, opts),
        scope("correct", row.id),
        onOk,
      ),
    remove: (row: MeasurementRow, onOk?: (snapshot: MeasurementRow) => void) =>
      run(
        (access, opts) => deleteMeasurement(access, { specimenId, id: row.id }, opts),
        scope("delete", row.id),
        onOk,
      ),
    restore: (snapshot: MeasurementRow, onOk?: (answer: MeasurementRow) => void) =>
      run(
        (access, opts) => restoreMeasurement(access, snapshot, opts),
        scope("restore", snapshot.id),
        onOk,
      ),
  };
}

/** What the sheet, the undo row and the page need of the writes. */
export type ReadingWrites = ReturnType<typeof useReadingWrites>;
