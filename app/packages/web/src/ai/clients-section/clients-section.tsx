import { useCallback } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { AiConnection } from "@pflanzendex/core";
import { MoreHelp } from "@/shared/ui/more-help";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useInvalidate, useWriteAction } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadConnections } from "../api/connections-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { ClientsSkeleton } from "./clients-section.skeleton";
import { EmptySheet, HOWTO_LAYER } from "./connect-step/connect-step";
import { Connection } from "./connection-card/connection-card";
import { WriteNotes } from "../write-notes/write-notes";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
const KEY = ["ai", "connections"] as const;
/** Connected clients per page inside the layer (starting value, assumption; US-QS-15). */
const PAGE = 2;

function List(props: { api: string; token: Token; rows: readonly AiConnection[] }) {
  const again = useInvalidate(KEY);
  const write = useWriteAction(props.token, again);
  return (
    <div className="min-w-0 max-w-xl">
      <Stack>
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
      </Stack>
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
