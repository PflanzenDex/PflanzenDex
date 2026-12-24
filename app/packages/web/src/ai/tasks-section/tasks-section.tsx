import { useCallback, useState } from "react";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { NewTask } from "./new-task/new-task";
import { Button } from "@/shared/ui/button";
import { MoreHelp } from "@/shared/ui/more-help";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { copyText } from "@/shared/platform/browser/clipboard";
import { entityKey, useInvalidate, useWriteAction } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { cancelTask, loadTasks, type AiTaskRow } from "../api/connections-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { NewTaskSkeleton, TasksSkeleton } from "./tasks-section.skeleton";
import { WriteNotes } from "../write-notes/write-notes";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import {
  EmptySheet,
  HOWTO_LAYER,
  NEW_TASK_LAYER,
} from "../clients-section/connect-step/connect-step";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
const KEY = ["ai", "tasks"] as const;
/** Tasks per page inside the layer (starting value, assumption; US-QS-15). */
const PAGE = 2;

const STATUS_TEXT: Record<AiTaskRow["status"], string> = {
  open: ui("tasks.status.open"),
  in_progress: ui("tasks.status.inProgress"),
  done: ui("tasks.status.done"),
  declined: ui("tasks.status.declined"),
  expired: ui("tasks.status.expired"),
};

function Task(props: {
  row: AiTaskRow;
  busy: boolean;
  onCopy: (text: string) => void;
  onCancel: () => void;
}) {
  const { row } = props;
  const name = `${row.title}: ${row.label}`;
  return (
    <div className="rounded-lg border border-border p-3">
      <Stack dense>
        <MetaLine justify="split" align="baseline">
          <strong className="break-all">{name}</strong>
          <span>{STATUS_TEXT[row.status]}</span>
        </MetaLine>
        {row.status === "in_progress" && row.clientName && (
          <p className="m-0 text-sm text-muted-foreground">
            {ui("tasks.working", { name: row.clientName })}
          </p>
        )}
        {row.status === "done" && (
          <p className="m-0 text-sm text-muted-foreground">{ui("tasks.resultInDrafts")}</p>
        )}
        {row.prompt && (
          <>
            <details>
              <DisclosureSummary>{ui("tasks.viewText")}</DisclosureSummary>
              <pre className="m-0 whitespace-pre-wrap break-words text-sm">{row.prompt}</pre>
            </details>
            <ControlRow>
              <Button
                size="sm"
                aria-label={ui("tasks.openLabel", { name })}
                onClick={() => props.onCopy(row.prompt ?? "")}
              >
                {ui("tasks.open")}
              </Button>
              <Button
                variant="plain"
                size="sm"
                disabled={props.busy}
                aria-label={ui("tasks.cancelLabel", { name })}
                onClick={props.onCancel}
              >
                {ui("tasks.cancel")}
              </Button>
            </ControlRow>
          </>
        )}
      </Stack>
    </div>
  );
}

/** No task yet (FX-81): a new task when a client is connected, else the step to connect one. */
function NoTasks({ clientConnected }: { clientConnected: boolean }) {
  return (
    <EmptySheet
      title={ui("tasks.emptyTitle")}
      layer={clientConnected ? NEW_TASK_LAYER : HOWTO_LAYER}
      label={ui(clientConnected ? "step.newTask" : "step.connect")}
    />
  );
}

function List(props: {
  api: string;
  token: Token;
  rows: readonly AiTaskRow[];
  clientConnected: boolean;
}) {
  const again = useInvalidate(KEY);
  const write = useWriteAction(props.token, again);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (text: string) =>
    setCopied((await copyText(text)) ? ui("tasks.copied") : ui("tasks.copyFailed"));
  return (
    <div className="min-w-0 max-w-xl">
      <Stack>
        <MoreHelp more={ui("tasks.more")}>{ui("tasks.intro")}</MoreHelp>
        {props.rows.length === 0 ? (
          <NoTasks clientConnected={props.clientConnected} />
        ) : (
          <ScrollEntries
            items={props.rows}
            pageSize={PAGE}
            label={ui("tasks.label")}
            getKey={(row) => row.id}
            renderItem={(row) => (
              <Task
                row={row}
                busy={write.running}
                onCopy={(t) => void copy(t)}
                onCancel={() =>
                  void write.run(
                    (t, opts) => cancelTask(props.api, t, row.id, opts),
                    ui("tasks.cancelled"),
                    entityKey("task", row.id, "cancel"),
                  )
                }
              />
            )}
          />
        )}
        <WriteNotes error={write.error} status={write.message ?? copied} />
      </Stack>
    </div>
  );
}

/** Tasks from the app to the AI client (US-KI-08): see the status, open in the client, copy as text, withdraw. */
export function TasksSection(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadTasks(props.api, t), [props.api]);
  return (
    <LoadFrame
      queryKey={KEY}
      token={props.token}
      load={load}
      loadingText={ui("tasks.loading")}
      loadingFallback={<TasksSkeleton label={ui("tasks.loading")} />}
    >
      {(data) => (
        <List
          api={props.api}
          token={props.token}
          rows={data.tasks}
          clientConnected={data.clientConnected}
        />
      )}
    </LoadFrame>
  );
}

/** The form for a new task (US-KI-08) in its own layer: it needs to know whether a client is connected. */
export function NewTaskPart(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadTasks(props.api, t), [props.api]);
  const again = useInvalidate(KEY);
  return (
    <LoadFrame
      queryKey={KEY}
      token={props.token}
      load={load}
      loadingText={ui("tasks.loading")}
      loadingFallback={<NewTaskSkeleton label={ui("tasks.loading")} />}
    >
      {(data) => (
        <NewTask
          api={props.api}
          token={props.token}
          connected={data.clientConnected}
          onCreated={again}
        />
      )}
    </LoadFrame>
  );
}
