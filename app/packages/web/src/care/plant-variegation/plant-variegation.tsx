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
type Props = { api: string; token: Token; specimenId: string };
type Sheet = { open: boolean; row: VariegationEventRow | null };

/** The writes of one plant's history: the sheet of an event, the photo that follows it and the removal behind its question. */
function useEventActions({ api, token, specimenId }: Props, invalidate: () => void) {
  const writes = useVariegationWrites(api, token, specimenId, invalidate);
  const upload = useEventUpload(api, token, specimenId, invalidate);
  const [sheet, setSheet] = useState<Sheet>({ open: false, row: null });
  const addButton = useRef<HTMLButtonElement>(null);
  const announce = useAnnounce()?.announce;
  const removal = useEventRemoval(writes, () => {
    announce?.(t("removed"));
    // The row of the control that asked is gone: the focus goes to the next step, after the question has closed (US-QS-08).
    window.setTimeout(() => addButton.current?.focus(), 0);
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
  return { writes, upload, sheet, addButton, removal, open, close, send };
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
  on,
  actions,
}: Props & {
  view: VariegationView;
  on: boolean;
  actions: ReturnType<typeof useEventActions>;
}) {
  const { writes, upload, removal } = actions;
  const readOnly = !on || !view.variegated;
  return (
    <Stack>
      {readOnly ? null : (
        <Button
          ref={actions.addButton}
          type="button"
          variant="tinted"
          size="touch"
          onClick={() => actions.open(null)}
        >
          {t("add")}
        </Button>
      )}
      {upload.status ? <StatusNote>{upload.status}</StatusNote> : null}
      {upload.failure ? <Banner variant="error">{upload.failure}</Banner> : null}
      <EventList
        events={view.events}
        access={{ api, token }}
        specimenId={specimenId}
        actions={
          readOnly ? undefined : { busy: writes.busy, onEdit: actions.open, onRemove: removal.ask }
        }
      />
    </Stack>
  );
}

/**
 * "Panaschierung" in the tab "Verlauf" of a plant (US-VAR-07): the events newest first, "Ereignis eintragen", and for each
 * event "Bearbeiten" and "Entfernen". Only a plant of a cultivar takes events; with the keeper switch off the logged ones
 * stay readable without the writes (P-12, US-ONB-09).
 */
export function PlantVariegation(props: Props) {
  const on = useFeature("variegation");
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
    <section aria-labelledby="variegation-heading">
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
        {(view) => <History {...props} view={view} on={on} actions={actions} />}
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
