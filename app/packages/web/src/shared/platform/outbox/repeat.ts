// Which press of a control is the entry that already waits (US-QS-10, US-QS-30): a press that repeats it adds no entry. Kept
// apart from `outbox.ts`, which holds the buffer itself.
import { currentTimeZone, todayLocal } from "@/shared/data/time-zone";
import type { QueuedRequest } from "@/shared/data/api";
import { list } from "./store";
import { waiterOf } from "./state";

/** The day an entry records: today in the zone of the request, unless it names one (US-QS-30, NFR-08). */
export function dayOf(request: QueuedRequest): string | undefined {
  const body = request.body as { date?: unknown; timeZone?: string } | undefined;
  if (!request.day || !body || body.date !== undefined) return undefined;
  return todayLocal(new Date(), body.timeZone ?? currentTimeZone());
}

/**
 * The waiting log entry that this press repeats: the last one that waits, with the same request and day. After a restart
 * no control knows that it was pressed, so it must not be logged twice (US-QS-30). Only the last one counts: what waits
 * behind an earlier one may have undone it. A write without a day creates or changes something and is always kept.
 */
export function twinOf(sub: string, request: QueuedRequest, day: string | undefined) {
  if (!request.day) return undefined;
  const last = list(sub).findLast((e) => !e.refused);
  const same =
    last !== undefined &&
    last.date === day &&
    last.request.method === request.method &&
    last.request.url === request.url &&
    JSON.stringify(last.request.body) === JSON.stringify(request.body);
  return same ? last : undefined;
}

/**
 * Whether this press repeats the entry that waits last: the same request and day from the same source (the form or hook
 * that tapped). A form opened again is another source, so identical input there is a write of its own (US-QS-10). Only the
 * last waiting entry counts, as in `twinOf`: a write queued behind it may have changed what the press means.
 */
export function repeatOf(
  sub: string,
  write: { request: QueuedRequest; source?: object | undefined },
): boolean {
  const last = list(sub).findLast((e) => !e.refused);
  if (!last || write.source === undefined || waiterOf(last.id)?.source !== write.source)
    return false;
  const { method, url, body } = write.request;
  return (
    last.date === dayOf(write.request) &&
    last.request.method === method &&
    last.request.url === url &&
    JSON.stringify(last.request.body) === JSON.stringify(body)
  );
}
