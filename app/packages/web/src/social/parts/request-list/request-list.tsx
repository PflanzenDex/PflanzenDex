import type { FriendRequest, OpenRequests } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld, type Held } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import table from "../../social.de.json";

const tx = texts(table);

/** A person without a stored display name stays unknown instead of being named by guess (P-08). */
export const nameOf = (name: string | null) => name ?? tx("name.unknown");

type Entry =
  | { kind: "incoming"; request: FriendRequest }
  | { kind: "outgoing"; request: FriendRequest; index: number };

/** Requests per page in the layer (starting value, assumption; US-QS-20). */
const PAGE_SIZE = 4;

function Incoming(props: {
  request: FriendRequest;
  busy: boolean;
  onAnswer: (id: string, decision: "accept" | "decline") => void;
}) {
  const { request: r } = props;
  const who = nameOf(r.otherName);
  return (
    <div className="rounded-lg border border-border p-3">
      <ControlRow justify="split">
        <span className="min-w-0 break-words">{tx("incoming.text", { name: who })}</span>
        <ControlRow as="span" nowrap>
          <Button
            type="button"
            size="touch"
            variant="tinted"
            disabled={props.busy}
            aria-label={tx("incoming.acceptLabel", { name: who })}
            onClick={() => props.onAnswer(r.id, "accept")}
          >
            {tx("incoming.accept")}
          </Button>
          <Button
            type="button"
            size="touch"
            variant="plain"
            disabled={props.busy}
            aria-label={tx("incoming.declineLabel", { name: who })}
            onClick={() => props.onAnswer(r.id, "decline")}
          >
            {tx("incoming.decline")}
          </Button>
        </ControlRow>
      </ControlRow>
    </div>
  );
}

/**
 * A request I sent (US-SOZ-02 SR-10): the name of the other side, its state and, while it is open, the plain button that
 * takes it back. A declined request shows "Nicht angenommen" and no button. `aria-disabled` (not `disabled`) keeps the focus
 * on the button while a withdraw goes out (F-0094).
 */
function Outgoing(props: {
  request: FriendRequest;
  index: number;
  busy: boolean;
  onWithdraw: (request: FriendRequest, index: number) => void;
}) {
  const { request: r } = props;
  const who = nameOf(r.otherName);
  const open = r.status === "requested";
  return (
    <div className="rounded-lg border border-border p-3">
      <ControlRow justify="split">
        <span className="min-w-0 break-words">{tx("outgoing.to", { name: who })}</span>
        <ControlRow as="span">
          <Badge variant={open ? "default" : "outline"}>
            {tx(open ? "outgoing.waiting" : "outgoing.declined")}
          </Badge>
          {open && (
            <Button
              type="button"
              size="touch"
              variant="plain"
              aria-disabled={props.busy || undefined}
              aria-label={tx("outgoing.withdrawLabel", { name: who })}
              onClick={() => {
                if (!props.busy) props.onWithdraw(r, props.index);
              }}
            >
              {tx("outgoing.withdraw")}
            </Button>
          )}
        </ControlRow>
      </ControlRow>
    </div>
  );
}

/**
 * The place of a request whose result the undo window names (SR-9, SR-11): the name of the request and its result line, no
 * button in the list (the undo of a sent request stays in the count row above the list).
 */
function Result(props: { held: Held<FriendRequest> }) {
  const { held } = props;
  return (
    <div className="rounded-lg border border-border p-3">
      <TextPair>
        <span className="min-w-0 break-words">
          {tx("outgoing.to", { name: nameOf(held.item.otherName) })}
        </span>
        <UndoRow
          result={held.result}
          subject={tx("outgoing.to", { name: nameOf(held.item.otherName) })}
        />
      </TextPair>
    </div>
  );
}

/**
 * The open requests (US-SOZ-01, US-SOZ-02), the content of the layer "Anfragen" (US-QS-20): what I sent first, newest first
 * (US-SOZ-02 SR-10), then what waits for my answer with "Annehmen" and "Ablehnen", in pages. A request that holds a result
 * for the undo window keeps its place and names the result (SR-9, SR-11). Before acceptance only the display name is shown,
 * never a collection (P-05). Without any request the section says what to do next (P-09). "Annehmen" is tinted and
 * "Ablehnen" plain: a request row holds no filled button (SG-BTN-02).
 */
export function RequestList(props: {
  requests: OpenRequests;
  /** The results of the undo window (`useRequestUndo`); they stand in the place of their request. */
  held: readonly Held<FriendRequest>[];
  busy: boolean;
  onAnswer: (id: string, decision: "accept" | "decline") => void;
  onWithdraw: (request: FriendRequest, index: number) => void;
}) {
  const outgoing = placeHeld(props.requests.outgoing, props.held, (r) => r.id);
  const entries: Entry[] = [
    ...outgoing.map((request, index): Entry => ({ kind: "outgoing", request, index })),
    ...props.requests.incoming.map((request): Entry => ({ kind: "incoming", request })),
  ];
  return (
    <section aria-label={tx("layers.requests")} className="flex min-w-0 flex-col">
      {entries.length === 0 ? (
        <EmptySection text={tx("requests.none")} />
      ) : (
        <ScrollEntries
          items={entries}
          pageSize={PAGE_SIZE}
          label={tx("layers.requests")}
          getKey={(e) => e.request.id}
          renderItem={(e) => {
            if (e.kind === "incoming")
              return <Incoming request={e.request} busy={props.busy} onAnswer={props.onAnswer} />;
            const held = props.held.find((h) => h.key === e.request.id);
            return held ? (
              <Result held={held} />
            ) : (
              <Outgoing
                request={e.request}
                index={e.index}
                busy={props.busy}
                onWithdraw={props.onWithdraw}
              />
            );
          }}
        />
      )}
    </section>
  );
}
