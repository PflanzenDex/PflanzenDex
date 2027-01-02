import type { AiConnection, AiRights } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button.with-write";
import { Select } from "@/shared/ui/select";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey, useWriteAction } from "../../../shared/data";
import { allowAgain, revokeConnection, setRights } from "../../api/connections-api";
import table from "../../ai.de.json";

const ui = texts(table);

const SHORT: Record<AiRights, string> = {
  read: ui("rights.short.read"),
  drafts: ui("rights.short.drafts"),
  write: ui("rights.short.write"),
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
type Run = ReturnType<typeof useWriteAction>["run"];
type RowProps = { api: string; row: AiConnection; busy: boolean; run: Run };

/** A request for a higher right: only the keeper's tap allows it (step-up, never silently). */
function Request({ api, row, busy, run }: RowProps) {
  const wanted = row.requestedRights;
  if (!wanted) return null;
  return (
    <div
      role="group"
      aria-label={ui("request.group", { name: row.clientName })}
      className="rounded-lg border border-border p-2"
    >
      <ControlRow>
        <span>{ui("request.text", { name: row.clientName, right: SHORT[wanted] })}</span>
        <Button
          size="sm"
          writing={busy}
          aria-label={ui("request.allowLabel", { right: SHORT[wanted], name: row.clientName })}
          onClick={() =>
            void run(
              (t, o) => setRights(api, t, { id: row.id, rights: wanted }, o),
              ui("request.allowed"),
              entityKey("client", row.id, `rights:${wanted}`),
            )
          }
        >
          {ui("request.allow")}
        </Button>
      </ControlRow>
    </div>
  );
}

function Controls({ api, row, busy, run }: RowProps) {
  const name = row.clientName;
  return (
    <ControlRow>
      <label className="flex items-center gap-2">
        {/* It keeps its width: the layer body breaks a word anywhere, and beside a full width field it would shrink. */}
        <span className="shrink-0">{ui("controls.right")}</span>
        <Select
          value={row.rights}
          writing={busy}
          aria-label={ui("controls.rightFor", { name })}
          onChange={(e) => {
            const rights = e.target.value as AiRights;
            void run(
              (t, o) => setRights(api, t, { id: row.id, rights }, o),
              ui("controls.changed"),
              entityKey("client", row.id, `rights:${rights}`),
            );
          }}
        >
          <option value="read">{ui("rights.read")}</option>
          <option value="drafts">{ui("rights.drafts")}</option>
          <option value="write">{ui("rights.write")}</option>
        </Select>
      </label>
      <Button
        variant="tinted"
        size="sm"
        writing={busy}
        aria-label={ui("controls.revokeLabel", { name })}
        onClick={() =>
          void run(
            (t, o) => revokeConnection(api, t, row.id, o),
            ui("controls.revoked"),
            entityKey("client", row.id, "revoke"),
          )
        }
      >
        {ui("controls.revoke")}
      </Button>
    </ControlRow>
  );
}

/** One connected client: name, state, since and last use, and its buttons (US-KI-07). */
export function Connection(props: RowProps) {
  const { api, row, run, busy } = props;
  const name = row.clientName;
  return (
    <div className="rounded-lg border border-border p-3">
      <Stack dense>
        <MetaLine justify="split" align="baseline">
          <strong className="break-all">{name}</strong>
          <span>
            {row.revokedAt
              ? ui("connection.revokedAt", { date: when(row.revokedAt) })
              : ui(`rights.${row.rights}`)}
          </span>
        </MetaLine>
        <p className="m-0 text-sm text-muted-foreground">
          {ui("connection.since", { date: when(row.createdAt) })}{" "}
          {row.lastUse
            ? ui("connection.lastUse", { date: when(row.lastUse) })
            : ui("connection.neverUsed")}
        </p>
        {row.revokedAt ? (
          <Button
            variant="tinted"
            size="sm"
            className="self-start"
            writing={busy}
            aria-label={ui("connection.allowAgainLabel", { name })}
            onClick={() =>
              void run(
                (t, o) => allowAgain(api, t, row.id, o),
                ui("connection.allowedAgain"),
                entityKey("client", row.id, "allow-again"),
              )
            }
          >
            {ui("connection.allowAgain")}
          </Button>
        ) : (
          <>
            <Request {...props} />
            <Controls {...props} />
          </>
        )}
      </Stack>
    </div>
  );
}
