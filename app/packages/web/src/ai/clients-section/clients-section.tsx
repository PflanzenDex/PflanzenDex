import { useCallback } from "react";
import type { AiConnection, AiRights } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { MoreHelp } from "@/shared/ui/more-help";
import { Select } from "@/shared/ui/select";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { entityKey, useInvalidate, useWriteAction } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { allowAgain, loadConnections, revokeConnection, setRights } from "../api/connections-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { ClientsSkeleton } from "./clients-section.skeleton";
import { EmptySheet, HOWTO_LAYER } from "./connect-step/connect-step";
import { WriteNotes } from "../write-notes/write-notes";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
const KEY = ["ai", "connections"] as const;
/** Connected clients per page inside the layer (starting value, assumption; US-QS-15). */
const PAGE = 2;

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
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2"
    >
      <span>{ui("request.text", { name: row.clientName, right: SHORT[wanted] })}</span>
      <Button
        size="sm"
        disabled={busy}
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
    </div>
  );
}

function Controls({ api, row, busy, run }: RowProps) {
  const name = row.clientName;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2">
        <span>{ui("controls.right")}</span>
        <Select
          value={row.rights}
          disabled={busy}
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
        disabled={busy}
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
    </div>
  );
}

function Connection(props: RowProps) {
  const { api, row, run, busy } = props;
  const name = row.clientName;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="break-all">{name}</strong>
        <span>
          {row.revokedAt
            ? ui("connection.revokedAt", { date: when(row.revokedAt) })
            : ui(`rights.${row.rights}`)}
        </span>
      </div>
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
          disabled={busy}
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
    </div>
  );
}

function List(props: { api: string; token: Token; rows: readonly AiConnection[] }) {
  const again = useInvalidate(KEY);
  const write = useWriteAction(props.token, again);
  return (
    <div className="flex min-w-0 max-w-xl flex-col gap-3">
      <MoreHelp more={ui("clients.more")}>{ui("clients.intro")}</MoreHelp>
      {props.rows.length === 0 ? (
        <EmptySheet title={ui("clients.empty")} layer={HOWTO_LAYER} label={ui("step.connect")} />
      ) : (
        <ScrollEntries
          items={props.rows}
          pageSize={PAGE}
          label={ui("clients.label")}
          getKey={(row) => row.id}
          renderItem={(row) => (
            <Connection api={props.api} row={row} busy={write.running} run={write.run} />
          )}
        />
      )}
      <WriteNotes error={write.error} status={write.message} />
    </div>
  );
}

/**
 * The connected AI clients of the account (US-KI-07): name, rights, since and last use, the change of the rights (also
 * the confirmation of a request for a higher right), the revocation and "allow again", in pages of whole clients. The
 * disclosure of where the data goes is part of it (US-KI-06); how to connect one is its own layer of "KI-Clients".
 */
export function AiClientsSection(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadConnections(props.api, t), [props.api]);
  return (
    <LoadFrame
      queryKey={KEY}
      token={props.token}
      load={load}
      loadingText={ui("clients.loading")}
      loadingFallback={<ClientsSkeleton label={ui("clients.loading")} />}
    >
      {(rows) => <List api={props.api} token={props.token} rows={rows} />}
    </LoadFrame>
  );
}
