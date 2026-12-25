import { useCallback, useState } from "react";
import {
  releaseRepeatKey,
  todayLocal,
  useHeldKeys,
  type ApiError,
  type KeyScope,
  type QueuedRequest,
  type Response,
} from "../../../../shared/data";
import { isOnline } from "@/shared/platform/browser/network";
import { useAnnounce, type Channel } from "@/shared/platform/announcer/context";
import { useReportNetworkNeed } from "@/shared/platform/browser/network-need/network-need";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { recordMeasurement, type MeasurementInput } from "../../../shared/api/measurements-api";
import { measurementText } from "../../../shared/text";
import table from "./measurement-photo.de.json";

const t = texts(table);

type Buffer = Channel["buffer"];

type Props = {
  api: string;
  specimenId: string;
  /** The plant's name: what waits is named with it (US-QS-30). */
  name: string;
  token: () => Promise<string | undefined>;
  invalidate: () => void;
  onSaved?: (() => void) | undefined;
};

/**
 * A measurement logged without a network (US-QS-30): it is kept on the device with its day and its plant and sent once
 * the network is back. `sendLater` takes a save without a photo while the device is offline, and is `undefined` for any
 * other. It answers as soon as the entry waits (`null`), so the form resets, and `waiting` says that it will be sent
 * until it has gone; a refusal at the tap comes back as the error. No token is asked for here: the delivery takes its
 * own.
 */
export function useQueuedMeasure(props: Props) {
  const { api, specimenId, name, token, invalidate, onSaved } = props;
  const buffer = useAnnounce()?.buffer;
  const keys = useHeldKeys();
  useReportNetworkNeed("kept");
  const [waiting, setWaiting] = useState<{ text: string } | null>(null);
  const queue = useCallback(
    async (to: Buffer, input: MeasurementInput, key: string): Promise<ApiError | null> => {
      const measurement = measurementText({ value: input.value, date: input.date ?? todayLocal() });
      const note = { text: t("queuedStatus", { measurement }) };
      const label = t("queued", { name, measurement });
      const hold = (request: QueuedRequest) =>
        new Promise<Response<unknown>>((done, fail) => {
          const stored = () => {
            setWaiting(note);
            done({ ok: true, value: undefined });
          };
          to({ token, request, success: label, after: invalidate, stored }).then((r) => {
            done(r);
            setWaiting((now) => (now === note ? null : now));
          }, fail);
        });
      const options = { key, label, day: true, buffer: hold };
      const r = await recordMeasurement({ api, token: "" }, specimenId, input, options).catch(
        () => ({
          ok: false as const,
          error: { code: "system.unexpected", text: errorText("system.unexpected") },
        }),
      );
      if (!r.ok) return r.error;
      onSaved?.();
      return null;
    },
    [api, specimenId, name, token, invalidate, onSaved],
  );
  const sendLater = useCallback(
    (input: MeasurementInput, photo: File | undefined, scope: KeyScope) => {
      // A new save takes the line of the one before away.
      setWaiting(null);
      if (photo || !buffer || isOnline()) return undefined;
      // The key of a lost answer goes with the entry, then it is free: the next save is a new measurement (US-QS-03).
      return queue(buffer, input, keys.take(scope)).then((error) => {
        if (!error) releaseRepeatKey(scope);
        return error;
      });
    },
    [buffer, queue, keys],
  );
  return { sendLater, waiting: waiting?.text ?? null };
}
