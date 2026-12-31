import { useCallback, useMemo, useRef, useState } from "react";
import { localToday, type VariegationEventRow, type VariegationView } from "@pflanzendex/core";
import { currentTimeZone, useFeature, useInvalidate } from "@/shared/data";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { ConfirmAlert } from "@/shared/patterns/responsive/confirm-alert/confirm-alert";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { Button } from "@/shared/ui/button";
import { refusalText } from "@/shared/lib/error-text";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { StatusNote } from "../shared/notices/notices";
import { VARIEGATION_TYPE_NAME } from "../shared/text";
import { EventSheet } from "./event-form/event-sheet/event-sheet";
import type { Submitted } from "./event-form/event-form";
import { EventList } from "./event-list/event-list";
import { useEventRemoval } from "./writes/use-event-removal";
import { useEventUpload } from "./writes/use-event-upload";
import { useVariegationWrites } from "./writes/use-variegation-writes";
import { loadVariegation } from "./variegation-api";
import { VariegationSkeleton } from "./plant-variegation.skeleton";
import table from "./plant-variegation.de.json";

const t = texts(table);
type Token = () => Promise<string | undefined>;
type Props = {
  api: string;
  token: Token;
  specimenId: string;
  /** The page of an archived plant: the events without any write (US-QS-32). */
  readOnly?: boolean | undefined;
};
type Sheet = { open: boolean; row: VariegationEventRow | null };

/** The writes of one plant's history: the sheet of an event, the photo that follows it and the removal behind its question. */
function useEventActions({ api, token, specimenId }: Props, invalidate: () => void) {
  const writes = useVariegationWrites(api, token, specimenId, invalidate);
  const upload = useEventUpload(api, token, specimenId, invalidate);
  const [sheet, setSheet] = useState<Sheet>({ open: false, row: null });
  const addButton = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const announce = useAnnounce()?.announce;
  const removal = useEventRemoval(writes, () => {
    announce?.(t("removed"));
    // The row of the control that asked is gone: after the question has closed, the focus goes to the next step, or to
    // the history where no event can be logged (US-QS-08).
    window.setTimeout(() => (addButton.current ?? section.current)?.focus(), 0);
  });
  const open = (row: VariegationEventRow | null) => {
    upload.reset();
    setSheet({ open: true, row });
  };
  const close = () => setSheet((s) => ({ ...s, open: false }));
  const send = async (submitted: Submitted, clear: () => void) => {
    const { input, photo, removePhoto } = submitted;
    const { row } = sheet;
    const r = row
      ? await writes.correct(row.id, { ...input, removePhoto }, clear)
      : await writes.record(input, clear);
    if (r.error) return r.error;
    // The event is saved: the photo follows without holding the sheet (US-WAC-06).
    if (photo) void upload.send(r.value.id, photo, Boolean(row?.photo) && !removePhoto);
    return null;
  };
  return { writes, upload, sheet, addButton, section, removal, open, close, send };
}

function Removal({
  removal,
  busy,
}: {
  removal: ReturnType<typeof useEventRemoval>;
  busy: boolean;
}) {
  const row = removal.asked;
  return (
    <ConfirmAlert
      open={row !== null}
      title={t("removeTitle")}
      text={
        row
          ? t("removeText", { type: VARIEGATION_TYPE_NAME[row.type], date: dateText(row.date) })
          : ""
      }
      confirmLabel={t("removeConfirm")}
      destructive
      busy={busy}
      error={removal.error ? refusalText(removal.error) : undefined}
      onConfirm={() => void removal.confirm()}
      onCancel={removal.cancel}
    />
  );
}

/** The loaded history: "Ereignis eintragen", the state of a photo upload and the events (US-VAR-07). */
function History({
  api,
  token,
  specimenId,
  view,
  writable,
  actions,
}: Props & {
  view: VariegationView;
  /** The logged events can be corrected and removed. */
  writable: boolean;
  actions: ReturnType<typeof useEventActions>;
}) {
  const { writes, upload, removal } = actions;
  return (
    <Stack>
      {writable && view.variegated ? (
        <Button
          ref={actions.addButton}
          type="button"
          variant="tinted"
          size="touch"
          onClick={() => actions.open(null)}
        >
          {t("add")}
        </Button>
      ) : null}
      {upload.status ? <StatusNote>{upload.status}</StatusNote> : null}
      {upload.failure ? <Banner variant="error">{upload.failure}</Banner> : null}
      <EventList
        events={view.events}
        access={{ api, token }}
        specimenId={specimenId}
        actions={
          writable ? { busy: writes.busy, onEdit: actions.open, onRemove: removal.ask } : undefined
        }
      />
    </Stack>
  );
}

/**
 * "Panaschierung" in the tab "Verlauf" of a plant (US-VAR-07): the events newest first, "Ereignis eintragen", and for each
 * event "Bearbeiten" and "Entfernen". Only a plant of a cultivar takes new events; those logged on any other plant can
 * still be corrected and removed (P-10). With the keeper switch off or on an archived plant they are read only (P-12,
 * US-ONB-09, US-QS-32).
 */
export function PlantVariegation(props: Props) {
  const writable = useFeature("variegation") && !props.readOnly;
  const { api, token, specimenId } = props;
  const key = useMemo(() => ["care", "variegation", specimenId], [specimenId]);
  const invalidate = useInvalidate(key);
  const load = useCallback(
    (current: string) => loadVariegation(api, current, specimenId),
    [api, specimenId],
  );
  const actions = useEventActions(props, invalidate);
  const { writes, removal } = actions;
  return (
    <section
      ref={actions.section}
      tabIndex={-1}
      aria-labelledby="variegation-heading"
      className="rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <h3 id="variegation-heading" className="sr-only">
        {t("heading")}
      </h3>
      <LoadFrame
        queryKey={key}
        token={token}
        load={load}
        loadingText={t("loading")}
        loadingFallback={<VariegationSkeleton label={t("loading")} />}
      >
        {(view) => <History {...props} view={view} writable={writable} actions={actions} />}
      </LoadFrame>
      <EventSheet
        open={actions.sheet.open}
        today={localToday(new Date(), currentTimeZone())}
        row={actions.sheet.row}
        busy={writes.busy}
        onSend={actions.send}
        onClose={actions.close}
      />
      <Removal removal={removal} busy={writes.busy} />
    </section>
  );
}
