// One draft of the inbox (US-KI-09): what the keeper adopts, where it comes from, and the two decisions (KI-R3).
import { useId } from "react";
import { readableText } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button.with-write";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { nameInText } from "@/shared/species-name/species-name";
import { entityKey, type useWriteAction } from "../../shared/data";
import table from "../ai.de.json";
import { adoptDraft, discardDraft, type AiDraftRow } from "../api/connections-api";
import { isolated } from "./drafts-section.client-text";
import { details, profile } from "./drafts-section.details";
import { DraftPhoto } from "./drafts-section.photo";
import { title, titleSpecies } from "./drafts-section.titles";

const ui = texts(table);

const STATUS_TEXT: Record<AiDraftRow["status"], string> = {
  open: ui("drafts.status.open"),
  adopted: ui("drafts.status.adopted"),
  discarded: ui("drafts.status.discarded"),
  expired: ui("drafts.status.expired"),
};

interface EntryProps {
  readonly api: string;
  readonly token: PhotoAccess["token"];
  readonly row: AiDraftRow;
  readonly busy: boolean;
  readonly run: ReturnType<typeof useWriteAction>["run"];
}

/** `described` names the lines under the title, so "Übernehmen" also reads out what the title leaves to them. */
function Decisions({ api, row, busy, run, described }: EntryProps & { described?: string }) {
  return (
    <ControlRow>
      <Button
        size="sm"
        writing={busy}
        aria-label={ui("drafts.adoptLabel", { title: title(row) })}
        aria-describedby={described}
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
        writing={busy}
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
  );
}

const Lines = ({ lines }: { readonly lines: readonly string[] }) =>
  lines.map((line) => (
    <p key={line} className="m-0 text-sm [overflow-wrap:anywhere]">
      {line}
    </p>
  ));

export function DraftEntry(props: EntryProps) {
  const { row } = props;
  const id = useId();
  const lines = details(row);
  const fields = profile(row);
  return (
    <div className="rounded-lg border border-border p-3">
      <Stack dense>
        <MetaLine justify="split" align="baseline">
          <strong className="break-words">{nameInText(title(row), titleSpecies(row))}</strong>
          <span>{STATUS_TEXT[row.status]}</span>
        </MetaLine>
        {lines.length > 0 && (
          <div id={id}>
            <Lines lines={lines} />
          </div>
        )}
        {fields.length > 0 && (
          <details>
            <DisclosureSummary>{ui("drafts.profile.view")}</DisclosureSummary>
            <Lines lines={fields} />
          </details>
        )}
        <DraftPhoto api={props.api} token={props.token} row={row} />
        <p className="m-0 text-sm text-muted-foreground">
          {ui("drafts.from", { name: isolated(readableText(row.clientName)) })}{" "}
          <bdi className="break-all">{readableText(row.source)}</bdi>
        </p>
        {row.status === "open" && (
          <Decisions {...props} {...(lines.length > 0 ? { described: id } : {})} />
        )}
      </Stack>
    </div>
  );
}
