import { useCallback } from "react";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { entityKey, useInvalidate, useWriteAction } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { adoptDraft, discardDraft, loadDrafts, type AiDraftRow } from "../api/connections-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { title, titleSpecies } from "./drafts-section.titles";
import { nameInText } from "@/shared/species-name/species-name";
import { DraftsSkeleton } from "./drafts-section.skeleton";
import { EmptySheet, NEW_TASK_LAYER } from "../clients-section/connect-step/connect-step";
import { WriteNotes } from "../write-notes/write-notes";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
const KEY = ["ai", "drafts"] as const;

const STATUS_TEXT: Record<AiDraftRow["status"], string> = {
  open: ui("drafts.status.open"),
  adopted: ui("drafts.status.adopted"),
  discarded: ui("drafts.status.discarded"),
  expired: ui("drafts.status.expired"),
};

function Draft(props: {
  api: string;
  row: AiDraftRow;
  busy: boolean;
  run: ReturnType<typeof useWriteAction>["run"];
}) {
  const { api, row, busy, run } = props;
  return (
    <div className="rounded-lg border border-border p-3">
      <Stack dense>
        <MetaLine justify="split" align="baseline">
          <strong className="break-words">{nameInText(title(row), titleSpecies(row))}</strong>
          <span>{STATUS_TEXT[row.status]}</span>
        </MetaLine>
        <p className="m-0 text-sm text-muted-foreground">
          {ui("drafts.from", { name: row.clientName })}{" "}
          <span className="break-all">{row.source}</span>
        </p>
        {row.status === "open" && (
          <ControlRow>
            <Button
              size="sm"
              disabled={busy}
              aria-label={ui("drafts.adoptLabel", { title: title(row) })}
              onClick={() =>
                void run(
                  (t, opts) => adoptDraft(api, t, row.id, opts),
                  ui("drafts.adopted"),
                  entityKey("draft", row.id, "adopt"),
                )
              }
            >
              {ui("drafts.adopt")}
            </Button>
            <Button
              variant="plain"
              size="sm"
              disabled={busy}
              aria-label={ui("drafts.discardLabel", { title: title(row) })}
              onClick={() =>
                void run(
                  (t, opts) => discardDraft(api, t, row.id, opts),
                  ui("drafts.discarded"),
                  entityKey("draft", row.id, "discard"),
                )
              }
            >
              {ui("drafts.discard")}
            </Button>
          </ControlRow>
        )}
      </Stack>
    </div>
  );
}

function List(props: { api: string; token: Token; rows: readonly AiDraftRow[] }) {
  const again = useInvalidate(KEY);
  const write = useWriteAction(props.token, again);
  return (
    <Stack>
      <p className="m-0 text-sm text-muted-foreground">{ui("drafts.intro")}</p>
      {props.rows.length === 0 ? (
        <EmptySheet
          title={ui("drafts.emptyTitle")}
          description={ui("drafts.empty")}
          layer={NEW_TASK_LAYER}
          label={ui("step.newTask")}
        />
      ) : (
        <ScrollEntries
          items={props.rows}
          pageSize={2}
          label={ui("drafts.label")}
          getKey={(row) => row.id}
          renderItem={(row) => (
            <Draft api={props.api} row={row} busy={write.running} run={write.run} />
          )}
        />
      )}
      <WriteNotes error={write.error} status={write.message} />
    </Stack>
  );
}

/** The inbox "Entwürfe" of the AI client's results (US-KI-09): adopt or discard each one (KI-R3). */
export function DraftsSection(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadDrafts(props.api, t), [props.api]);
  return (
    <LoadFrame
      queryKey={KEY}
      token={props.token}
      load={load}
      loadingText={ui("drafts.loading")}
      loadingFallback={<DraftsSkeleton label={ui("drafts.loading")} />}
    >
      {(rows) => <List api={props.api} token={props.token} rows={rows} />}
    </LoadFrame>
  );
}
