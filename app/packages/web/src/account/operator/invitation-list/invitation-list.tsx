import { INVITATION_PAGE, type InvitationRecord, type InvitationStatus } from "@pflanzendex/core";
import { useMemo, useRef } from "react";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import type { EntriesPaging } from "@/shared/patterns/responsive/entry-list/paging/paging";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld, useReturnFocus, type Held } from "@/shared/feedback/undo-row/use-undo";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { Button } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Skeleton } from "@/shared/ui/skeleton";
import { errorText } from "@/shared/lib/error-text";
import { instantText } from "../../api/access-api";
import type { Token } from "../operator-page/operator-actions";
import type { OperatorUndo } from "../operator-page/use-operator-undo";
import table from "./invitation-list.de.json";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { useInvitationPages, type InvitationPages } from "./use-invitation-pages";

const ui = texts(table);

const STATUS_TEXT: Record<InvitationStatus, string> = {
  open: ui("status.open"),
  redeemed: ui("status.redeemed"),
  withdrawn: ui("status.withdrawn"),
  expired: ui("status.expired"),
};

/**
 * One invitation (US-ACC-05): its state in words, never its code, and the dates; the state and each date break between
 * them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). While its withdrawal can be taken back the line has no
 * state, because the undo row says it. An open code has "Code zurückziehen"; the row stays in its place with "Zurückgezogen ·
 * Rückgängig" for 8 seconds (SG-FEED-03, issue 2080).
 */
function InvitationRow(props: {
  record: InvitationRecord;
  index: number;
  held: Held<InvitationRecord> | undefined;
  undo: OperatorUndo;
  running: boolean;
}) {
  const { record: i, held, undo } = props;
  const withdraw = useRef<HTMLButtonElement>(null);
  useReturnFocus(held !== undefined, withdraw);
  const created = instantText(i.createdAt);
  return (
    <div className="rounded-card border border-border p-3">
      <TextPair align="start">
        <p className="m-0 w-full">
          {metaParts(
            <>
              {held ? null : <strong>{STATUS_TEXT[i.status]}</strong>}
              {held ? null : " · "}
              {ui("created", { date: created })}
              {" · "}
              {ui("expires", { date: instantText(i.expiresAt) })}
              {i.redeemedAt ? ` · ${ui("redeemed", { date: instantText(i.redeemedAt) })}` : ""}
            </>,
          )}
        </p>
        {held ? (
          <UndoRow
            result={held.result}
            subject={ui("withdrawFor", { date: created })}
            onUndo={() => void undo.restore(i)}
            busy={props.running}
            needsNetwork
          />
        ) : (
          i.status === "open" && (
            <Button
              ref={withdraw}
              type="button"
              variant="plain"
              size="sm"
              className="-ml-3"
              needsNetwork
              aria-label={ui("withdrawFor", { date: created })}
              aria-disabled={props.running || undefined}
              onClick={() => {
                if (!props.running) void undo.withdraw(i, props.index);
              }}
            >
              {ui("withdraw")}
            </Button>
          )
        )}
      </TextPair>
    </div>
  );
}

/** The server paging of the list (issue 1613): the total, the loading state and a failure's text, as the lists of plants have it. */
function pagingOf(list: InvitationPages): EntriesPaging {
  return {
    total: list.total ?? 0,
    loading: list.loadingMore,
    ...(list.error === undefined ? {} : { failure: list.error.text || ui("failed") }),
    onMore: list.loadMore,
    onRetry: list.retry,
    loadingText: ui("loadingMore"),
    retryText: ui("retry"),
    placeholder: <Skeleton className="h-20 w-full" />,
  };
}

/** The first page failed: the German text of its code and a way to try again (P-09, P-10). */
function ListFailure(props: { list: InvitationPages }) {
  return (
    <Banner variant="error" action={{ label: ui("retry"), onClick: props.list.retry }}>
      {props.list.error ? errorText(props.list.error.code) : ui("failed")}
    </Banner>
  );
}

/**
 * Every invitation of the operator, newest first, in pages of 20 as the list scrolls (US-ACC-05, issue 1613): nothing is cut
 * off silently, the end marker names the count once all are there. The state lives in the page, so a reload of its data keeps
 * the rows that wait for their undo in their places (`placeHeld`).
 */
export function InvitationList(props: {
  api: string;
  token: Token;
  undo: OperatorUndo;
  running: boolean;
}) {
  const { undo } = props;
  const list = useInvitationPages(props.api, props.token);
  const held = undo.codes.held;
  const items = useMemo(
    () => placeHeld(list.invitations, held, (i) => i.id),
    [list.invitations, held],
  );
  if (list.status === "pending")
    return (
      <p role="status" className="m-0 text-sm text-muted-foreground">
        {ui("loading")}
      </p>
    );
  if (list.status === "error" && items.length === 0) return <ListFailure list={list} />;
  if (items.length === 0) return <EmptySection text={ui("none")} />;
  // Only an open code and a withdrawn one with its undo write; a list of closed codes has no line.
  const writes = held.length > 0 || items.some((i) => i.status === "open");
  return (
    // One reason line for every open code (US-QS-30).
    <NetworkSlot reason={writes ? undefined : null}>
      <ScrollEntries
        items={items}
        pageSize={INVITATION_PAGE.size}
        label={ui("label")}
        getKey={(i) => i.id}
        paging={pagingOf(list)}
        renderItem={(i, index) => (
          <InvitationRow
            record={i}
            index={index}
            held={held.find((h) => h.key === i.id)}
            undo={undo}
            running={props.running}
          />
        )}
      />
    </NetworkSlot>
  );
}
