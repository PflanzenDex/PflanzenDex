import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button.with-write";
import { texts } from "@/shared/lib/text-rules/texts";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import type { AiTaskRow } from "../../api/connections-api";
import table from "../../ai.de.json";

const ui = texts(table);

const STATUS_TEXT: Record<AiTaskRow["status"], string> = {
  open: ui("tasks.status.open"),
  in_progress: ui("tasks.status.inProgress"),
  done: ui("tasks.status.done"),
  declined: ui("tasks.status.declined"),
  expired: ui("tasks.status.expired"),
};

/** One task of the list (US-KI-08): its status, its text to copy, and the way to withdraw it. */
export function TaskRow(props: {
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
                writing={props.busy}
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
