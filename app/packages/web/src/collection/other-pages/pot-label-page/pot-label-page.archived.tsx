import { useCallback, useRef, useState } from "react";
import type { Specimen } from "@pflanzendex/core";
import { Banner, RefusalClose } from "@/shared/patterns/states/banner/banner";
import { entityRun, useInvalidate, useWriteAction, type ApiError } from "@/shared/data";
import { errorText, refusalText } from "@/shared/lib/error-text";
import { useSay } from "@/shared/platform/announcer/use-say";
import { useFocusNear } from "@/shared/feedback/undo-row/use-focus-near";
import { UNKNOWN, dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { Button } from "@/shared/ui/button";
import { ArchiveReasonSelect } from "../../archived/archive-reason-select/archive-reason-select";
import { reasonText } from "../../archived/archive-reason-select/archive-reason-text";
import { restoreSpecimen } from "../../archived/archived-api";
import { useArchiveReason } from "../../specimens/hooks/use-archive-reason";
import { COLLECTION_KEY } from "../../specimens/hooks/use-collection";
import table from "./pot-label-page.de.json";

type Token = () => Promise<string | undefined>;
const ui = texts(table);

const dateOf = (iso: string | null) => (iso ? dateText(iso) : UNKNOWN);

/** The restored plant takes the whole view: the focus goes to what stands there now, not to the body (US-QS-15). */
function RestoreButton(props: { busy: boolean; onRestore: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusNear(button, true);
  return (
    <Button
      ref={button}
      type="button"
      size="touch"
      variant="tinted"
      blocked={props.busy}
      onClick={props.onRestore}
    >
      {ui("restore")}
    </Button>
  );
}

/**
 * An archived plant (owner answers Q-85 and Q-137, US-QS-32): "Archiviert am …" on top, the reason ("Grund unbekannt" while
 * none is set, P-08) with the select "Grund angeben" (US-BES-07, issue 1977), and the one action "Pflanze wiederherstellen".
 * The reason saves at once; the live region says the result, and a refusal shows as an alert under the select (P-10).
 */
export function Archived(props: {
  api: string;
  token: Token;
  id: string;
  specimen: Specimen;
  back: PageBack;
}) {
  const { api, token, id, specimen, back } = props;
  const refresh = useInvalidate(COLLECTION_KEY);
  const reloadLabel = useInvalidate(["label", "specimen", id]);
  const reload = useCallback(() => {
    refresh();
    reloadLabel();
  }, [refresh, reloadLabel]);
  const write = useWriteAction(token, reload);
  const run = entityRun(write, "specimen", id);
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const note = useCallback((_id: string, error: ApiError | null) => setRefusal(error), []);
  const setReason = useArchiveReason({ api, token, after: reload, note, say: useSay() });
  return (
    <section aria-labelledby="pot-label-title" className="min-w-0">
      <Stack>
        <PageHeader headingId="pot-label-title" title={specimen.name} back={back} />
        <p className="text-sm">{ui("archivedOn", { date: dateOf(specimen.archivedAt) })}</p>
        <p className="text-sm">{reasonText(specimen.archivedReason)}</p>
        <ArchiveReasonSelect
          value={specimen.archivedReason}
          onChange={(reason) => setReason(specimen, reason)}
        />
        {refusal ? <Banner variant="error">{refusalText(refusal)}</Banner> : null}
        <p className="text-sm">
          {specimen.caughtAt
            ? ui("caughtOn", { date: dateOf(specimen.caughtAt) })
            : ui("caughtUnknown")}
        </p>
        {write.message ? (
          <p role="status" className="text-sm">
            {write.message}
          </p>
        ) : null}
        {write.error ? (
          <p role="alert" className="rounded-lg border border-destructive p-2 text-sm">
            {errorText(write.error.code)}
            <RefusalClose error={write.error} />
          </p>
        ) : null}
        <RestoreButton
          busy={write.running}
          onRestore={() => run((t, o) => restoreSpecimen(api, t, id, o), ui("restored"), "restore")}
        />
      </Stack>
    </section>
  );
}
