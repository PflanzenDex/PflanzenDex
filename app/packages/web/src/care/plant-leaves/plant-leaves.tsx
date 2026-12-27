import { useCallback, useMemo, useState } from "react";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { localToday } from "@pflanzendex/core";
import { currentTimeZone, useFeature, useInvalidate, type ApiError } from "@/shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { Button } from "@/shared/ui/button";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import { PageGuard } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/page-guard";
import { texts } from "@/shared/lib/text-rules/texts";
import { RefusalAlert } from "../shared/notices/notices";
import { loadLeafLog } from "./leaves-api";
import { LeafForm } from "./leaf-form/leaf-form";
import { LeafList } from "./leaf-list/leaf-list";
import { useLeafWrites } from "./leaf-list/use-leaf-writes";
import { useRemoval } from "./leaf-list/use-removal";
import table from "./plant-leaves.de.json";
import { LeafLogSkeleton } from "./plant-leaves.skeleton";

const t = texts(table);
type Token = () => Promise<string | undefined>;
type Props = { api: string; token: Token; specimenId: string };

/**
 * "Neue Blätter" in the tab "Verlauf" of a plant (US-WAC-07): the count, the comparison of the newest leaf, the last
 * leaves newest first in pages, a quick "Blatt festhalten" with today's date, and the details (date, sizes, note) in a form.
 * Without leaves it says what to do next (P-09). With the keeper switch off the logged leaves stay readable, without
 * "Blatt festhalten", the form and the removal: recorded facts stay visible, only the writes go (P-12, US-ONB-09).
 */
export function PlantLeaves(props: Props) {
  const on = useFeature("leaf_log");
  return <LeafLog {...props} readOnly={!on} />;
}

/**
 * The sheet "with details": typed input asks "Eingabe verwerfen?" before the sheet closes or the page is left (SG-FORM-06).
 * The form starts over after each close: what was typed is saved or discarded by then. A direct link gets the plant's
 * overview below it.
 */
function LeafSheet(props: {
  open: boolean;
  today: string;
  onSend: Parameters<typeof LeafForm>[0]["onSend"];
  onClose: () => void;
}) {
  const [round, setRound] = useState(0);
  return (
    <PageGuard onBack={props.onClose} parentSearch="">
      {(close, refusals) => (
        <ResponsiveModal
          title={t("form.title")}
          closeLabel={t("form.close")}
          open={props.open}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          closeRefusals={refusals}
          onExited={() => setRound((n) => n + 1)}
        >
          <LeafForm key={round} today={props.today} onSend={props.onSend} onSaved={props.onClose} />
        </ResponsiveModal>
      )}
    </PageGuard>
  );
}

/** Two equal columns, both 48 px high, no wrap at 360 px (US-WAC-07); neither is filled: the layer has one filled action (US-QS-15). */
function NewLeafButtons(props: { busy: boolean; onQuick: () => void; onDetails: () => void }) {
  return (
    <NetworkSlot>
      <Columns kind="pair">
        <Button
          type="button"
          variant="tinted"
          size="touch"
          disabled={props.busy}
          needsNetwork
          onClick={props.onQuick}
        >
          {t("newLeaf")}
        </Button>
        <Button type="button" variant="tinted" size="touch" onClick={props.onDetails}>
          {t("withDetails")}
        </Button>
      </Columns>
    </NetworkSlot>
  );
}

function LeafLog({ api, token, specimenId, readOnly }: Props & { readOnly: boolean }) {
  const key = useMemo(() => ["care", "leaves", specimenId], [specimenId]);
  const invalidate = useInvalidate(key);
  const writes = useLeafWrites(api, token, specimenId, invalidate);
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const load = useCallback(
    (current: string) => loadLeafLog(api, current, specimenId),
    [api, specimenId],
  );
  const today = localToday(new Date(), currentTimeZone());
  const clear = () => setRefusal(null);
  const quick = async () => setRefusal(await writes.send({}, clear));
  const removal = useRemoval(writes, setRefusal);
  return (
    <section aria-labelledby="leaf-heading">
      <Stack>
        <h3 id="leaf-heading" className="sr-only">
          {t("heading")}
        </h3>
        {readOnly ? null : (
          <NewLeafButtons
            busy={writes.busy}
            onQuick={() => void quick()}
            onDetails={() => setFormOpen(true)}
          />
        )}
        {refusal && <RefusalAlert error={refusal} />}
        <LoadFrame
          queryKey={key}
          token={token}
          load={load}
          loadingText={t("loading")}
          loadingFallback={<LeafLogSkeleton label={t("loading")} />}
        >
          {(view) => (
            <LeafList
              view={view}
              busy={writes.busy}
              readOnly={readOnly}
              onRemove={(row, index) => void removal.remove(row, index)}
              removal={removal}
            />
          )}
        </LoadFrame>
        {readOnly ? null : (
          <LeafSheet
            open={formOpen}
            today={today}
            onSend={writes.send}
            onClose={() => setFormOpen(false)}
          />
        )}
      </Stack>
    </section>
  );
}
