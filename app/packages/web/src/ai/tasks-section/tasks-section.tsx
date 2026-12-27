import { useCallback, useEffect, useRef, useState } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { NewTask } from "./new-task/new-task";
import { TaskRow } from "./task-row/task-row";
import { MoreHelp } from "@/shared/ui/more-help";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { copyText } from "@/shared/platform/browser/clipboard";
import { returnFocus } from "@/shared/platform/routing/route-focus/view-start";
import { entityKey, useInvalidate, useWriteAction } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { cancelTask, loadTasks, type AiTaskRow } from "../api/connections-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { NewTaskSkeleton, TasksSkeleton } from "./tasks-section.skeleton";
import { WriteNotes } from "../write-notes/write-notes";
import {
  EmptyConnect,
  EmptySheet,
  NEW_TASK_LAYER,
} from "../clients-section/connect-step/connect-step";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
const KEY = ["ai", "tasks"] as const;
/** Tasks per page inside the layer (starting value, assumption; US-QS-15). */
const PAGE = 2;

/**
 * The first task takes the place of the empty state and its button, on which the sheet of the new task left the focus: it
 * then goes to the start of the view, and only when nothing else holds it (US-QS-08).
 */
function useFocusAfterFirstTask(count: number): void {
  const none = useRef(count === 0);
  useEffect(() => {
    if (none.current && count > 0) returnFocus(null);
    none.current = count === 0;
  }, [count]);
}

/** No task yet (FX-81): a new task when a client is connected, else the step to connect one. */
function NoTasks({ clientConnected }: { clientConnected: boolean }) {
  return clientConnected ? (
    <EmptySheet title={ui("tasks.emptyTitle")} layer={NEW_TASK_LAYER} label={ui("step.newTask")} />
  ) : (
    <EmptyConnect title={ui("tasks.emptyTitle")} />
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
  useFocusAfterFirstTask(props.rows.length);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (text: string) =>
    setCopied((await copyText(text)) ? ui("tasks.copied") : ui("tasks.copyFailed"));
  return (
    <div className="min-w-0">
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
              <TaskRow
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
export function NewTaskPart(props: { api: string; token: Token; onSaved?: () => void }) {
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
          onSaved={props.onSaved}
        />
      )}
    </LoadFrame>
  );
}
