import { useCallback, useState } from "react";
import {
  ANSWER_ACCEPT,
  ANSWER_DECLINE,
  SWAP_ACTION_CANCEL,
  SWAP_ACTION_PROPOSE,
  type SwapOverview,
  type SwapSide,
} from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { errorText } from "@/shared/lib/error-text";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { entityKey, useInvalidate, useWriteAction } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { answerSwap, confirmHandover, loadSwaps, type AnswerInput } from "../../api/swaps-api";
import { useCardPageSize } from "@/shared/patterns/responsive/entry-list/card-page-size";
import { SwapCard } from "./swap-card/swap-card";
import { PLANT_TYPE, swapTitle } from "./swap-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../swap.de.json";
import { SwapRequestsSkeleton } from "./swap-requests.skeleton";

const t = texts(table);

const KEY = ["swap", "swaps"] as const;
type Token = () => Promise<string | undefined>;

/** What the keeper reads after an answer: what happened and what comes next (P-09). */
function doneText(s: SwapSide, a: AnswerInput): string {
  const who = s.otherName ?? "dem Freund";
  const title = swapTitle(s);
  switch (a.action) {
    case ANSWER_ACCEPT:
      return `Du hast die Anfrage von ${who} für ${title} angenommen. Das Angebot ist reserviert, weitere Anfragen dafür sind abgelehnt.`;
    case ANSWER_DECLINE:
      return `Du hast die Anfrage von ${who} für ${title} abgelehnt.`;
    case SWAP_ACTION_PROPOSE:
      return `Dein Vorschlag an ${who} ist gesendet. Die Anfrage bleibt offen.`;
    case SWAP_ACTION_CANCEL:
      return "Die Zusage ist zurückgezogen. Das Angebot ist wieder offen.";
    default:
      return "Deine Anfrage ist zurückgezogen.";
  }
}

/**
 * What the keeper reads after confirming the handover: waiting for the other side, or done (P-09, P-10). The archive fact of
 * a plant is not repeated here: the giver's card names it once, while the plant is archived (US-SOZ-11, Q-149). A cutting or
 * offshoot stays in the collection, and the text says so.
 */
function handoverText(s: SwapSide, status: "waiting" | "handed_over"): string {
  if (status === "waiting") return t("handover.waiting", { who: s.otherName ?? "der Freund" });
  if (s.role === "recipient") return t("handover.doneRecipient");
  if (s.type === PLANT_TYPE) return t("handover.done");
  return t("handover.doneKept");
}

/** The requests for my offers and the ones I sent in one list, each marked, so one list serves both (US-QS-20). */
function Section(props: {
  rows: readonly { s: SwapSide; caption: string }[];
  size: number;
  busy: boolean;
  onAnswer: (s: SwapSide, a: AnswerInput) => void;
  onHandover: (s: SwapSide, marker: string | null) => void;
}) {
  return (
    <ScrollEntries
      items={props.rows}
      pageSize={props.size}
      label={t("requests.title")}
      getKey={(r) => r.s.swapId}
      renderItem={({ s, caption }) => (
        <div className="grid gap-1">
          <span className="text-sm font-semibold text-muted-foreground">{caption}</span>
          <SwapCard
            s={s}
            busy={props.busy}
            onAnswer={(a) => props.onAnswer(s, a)}
            onHandover={(m) => props.onHandover(s, m)}
          />
        </div>
      )}
    />
  );
}

function Body(props: { data: SwapOverview; api: string; token: Token; onWritten: () => void }) {
  const { data, api } = props;
  const write = useWriteAction(props.token, props.onWritten);
  const size = useCardPageSize();
  // The handover answers `waiting` or `handed_over`, so its message depends on the answer (P-09).
  const [handed, setHanded] = useState<string | null>(null);
  const answer = (s: SwapSide, a: AnswerInput) => {
    setHanded(null);
    void write.run(
      (t, opts) => answerSwap({ api, token: t }, s.swapId, a, opts),
      doneText(s, a),
      // Set-state with a chosen action (accept, decline, propose): the action stays, the free-text reason and
      // proposal are the body (US-QS-03).
      entityKey("swap", s.swapId, `answer:${a.action}`),
    );
  };
  const handover = (s: SwapSide, marker: string | null) => {
    setHanded(null);
    void write.run(
      async (t, opts) => {
        const r = await confirmHandover({ api, token: t }, s.swapId, marker, opts);
        if (r.ok) setHanded(handoverText(s, r.value.status));
        return r;
      },
      "",
      entityKey("swap", s.swapId, `handover:${marker}`),
    );
  };
  if (data.received.length === 0 && data.sent.length === 0)
    return <EmptySection text={t("requests.none")} />;
  return (
    <>
      {(write.message || handed) && (
        <p role="status" className="rounded-lg border border-border p-3">
          {write.message || handed}
        </p>
      )}
      {write.error && (
        <p role="alert" className="rounded-lg border border-destructive p-3 text-destructive">
          {errorText(write.error.code)}
          <RefusalClose error={write.error} />
        </p>
      )}
      <Section
        rows={[
          ...data.received.map((s) => ({ s, caption: t("requests.received") })),
          ...data.sent.map((s) => ({ s, caption: t("requests.sent") })),
        ]}
        size={size}
        busy={write.running}
        onAnswer={answer}
        onHandover={handover}
      />
    </>
  );
}

/**
 * The requests of the exchange (US-SOZ-10): the requests for my offers with the actions accept, decline (optionally
 * with a reason), propose something else and, once accepted, withdraw the acceptance; and the requests I sent with
 * their state and the option to withdraw them. Both sides see the same state; finished swaps stay with the reason or
 * the cause (P-10). Without any swap the section says what to do next (P-09).
 */
export function SwapRequests(props: { api: string; token: Token }) {
  const { api, token } = props;
  const reload = useInvalidate(KEY);
  const load = useCallback((t: string) => loadSwaps(api, t), [api]);
  return (
    <section
      aria-labelledby="swap-requests-title"
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3"
    >
      <h2 id="swap-requests-title" className="sr-only">
        {t("requests.title")}
      </h2>
      <LoadFrame
        queryKey={KEY}
        token={token}
        load={load}
        loadingText={t("requests.loading")}
        loadingFallback={<SwapRequestsSkeleton label={t("requests.loading")} />}
      >
        {(data: SwapOverview) => <Body data={data} api={api} token={token} onWritten={reload} />}
      </LoadFrame>
    </section>
  );
}
