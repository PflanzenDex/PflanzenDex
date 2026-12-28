import { useCallback } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useInvalidate, useWriteAction } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadDrafts, type AiDraftRow } from "../api/connections-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { DraftEntry } from "./drafts-section.entry";
import { DraftsSkeleton } from "./drafts-section.skeleton";
import { EmptySheet, NEW_TASK_LAYER } from "../clients-section/connect-step/connect-step";
import { WriteNotes } from "../write-notes/write-notes";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
const KEY = ["ai", "drafts"] as const;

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
            <DraftEntry
              api={props.api}
              token={props.token}
              row={row}
              busy={write.running}
              run={write.run}
            />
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
