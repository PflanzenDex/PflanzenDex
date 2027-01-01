import { useCallback, useState } from "react";
import {
  ANSWER_ACCEPT,
  ANSWER_DECLINE,
  SWAP_ACTION_CANCEL,
  SWAP_ACTION_PROPOSE,
  type SwapOverview,
  type SwapSide,
} from "@pflanzendex/core";
import { entityKey, useInvalidate, useWriteAction, type OnBuffered } from "../../../shared/data";
import { loadCounterChoices } from "../../api/exchange-api";
import {
  answerSwap,
  confirmHandover,
  loadSwaps,
  SWAPS_KEY,
  type AnswerInput,
} from "../../api/swaps-api";
import { SwapCard } from "../../parts/swap-requests/swap-card/swap-card";
import { isWaiting, PLANT_TYPE, swapLines, swapTitle } from "../../parts/swap-requests/swap-text";
import type { CounterEdit } from "../../parts/swap-requests/requester-actions/requester-actions";
import { WriteNotice } from "../../parts/write-notice/write-notice";
import { EntryPage, listAddress } from "../entry-page/entry-page";
import { counterWrite } from "./counter-write";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { namedSpecies } from "@/shared/species-name/species-name";
import table from "../../swap.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * The refusals that mean the new plant needs a marker of its own: the recipient already holds the species, and the marker or the
 * name derived from it is taken (DM-BES-03, issue 2005). Once one of them came back, the field stays until the handover is done.
 */
const MARKER_CODES: readonly string[] = [
  "specimen.marker_required",
  "specimen.marker_taken",
  "specimen.name_taken",
];

/** Every list of the exchange changes with an answer or a handover: the requests, the history and my offers. */
const ALL_SWAP = ["swap"] as const;

/** What the keeper reads after an answer: what happened and what comes next (P-09). */
function doneText(s: SwapSide, a: AnswerInput): string {
  const who = s.otherName ?? t("swap.friendFallback");
  const title = swapTitle(s);
  switch (a.action) {
    case ANSWER_ACCEPT:
      return t("swap.done.accept", { who, title });
    case ANSWER_DECLINE:
      return t("swap.done.decline", { who, title });
    case SWAP_ACTION_PROPOSE:
      return t("swap.done.propose", { who: s.otherName ?? t("swap.friendFallbackAcc") });
    case SWAP_ACTION_CANCEL:
      return t("swap.done.cancel");
    default:
      return t("swap.done.withdraw");
  }
}

/**
 * What the keeper reads after confirming the handover: waiting for the other side, or done and where the giver's plant is now
 * (P-09, P-10): a plant is in the archive, a cutting or offshoot stays in the collection (US-SOZ-11, Q-149). The name is the
 * plant's own; without one the text still says it (P-08).
 */
function handoverText(s: SwapSide, status: "waiting" | "handed_over"): string {
  if (status === "waiting")
    return t("handover.waiting", { who: s.otherName ?? t("swap.friendFallbackNom") });
  if (s.role === "recipient") return t("handover.doneRecipient");
  const name = s.specimenName;
  if (s.type === PLANT_TYPE)
    return name ? t("handover.doneArchived", { name }) : t("handover.doneArchivedUnnamed");
  return name ? t("handover.doneKept", { name }) : t("handover.doneKeptUnnamed");
}

function RequestBody(props: { s: SwapSide; api: string; token: Token; onWritten: () => void }) {
  const { s, api } = props;
  const write = useWriteAction(props.token, props.onWritten);
  // The handover answers `waiting` or `handed_over`, and the change of the counter-offer `changed` or not, so their message
  // depends on the answer (P-09).
  const [handed, setHanded] = useState<string | null>(null);
  // The field of the marker shows from the first refusal that asks for one; a later refusal of the marker keeps it, so the keeper
  // can change what was typed (issue 2005).
  const [askMarker, setAskMarker] = useState(false);
  const answer = (a: AnswerInput) => {
    setHanded(null);
    void write.run(
      (tk, opts) => answerSwap({ api, token: tk }, s.swapId, a, opts),
      doneText(s, a),
      // Set-state with a chosen action (accept, decline, propose): the action stays, the free-text reason and
      // proposal are the body (US-QS-03).
      entityKey("swap", s.swapId, `answer:${a.action}`),
    );
  };
  const handover = (marker: string | null, onBuffered: OnBuffered) => {
    setHanded(null);
    void write.run(
      async (tk, opts) => {
        const label = s.specimenName
          ? t("handover.queued", { name: s.specimenName })
          : t("handover.queuedUnnamed");
        const r = await confirmHandover({ api, token: tk }, s.swapId, marker, { ...opts, label });
        if (r.ok) setHanded(handoverText(s, r.value.status));
        else if (MARKER_CODES.includes(r.error.code)) setAskMarker(true);
        return r;
      },
      "",
      entityKey("swap", s.swapId, `handover:${marker}`),
      onBuffered,
    );
  };
  const counter: CounterEdit = {
    token: props.token,
    load: useCallback((tk: string) => loadCounterChoices(api, tk), [api]),
    onSend: (input, tap) => {
      setHanded(null);
      return counterWrite(write, api, s, setHanded)(input, tap.onBuffered);
    },
  };
  return (
    <Stack>
      <WriteNotice
        message={handed || write.message}
        species={namedSpecies(s.speciesLatin, s.speciesGerman)}
        error={write.error}
      />
      <SwapCard
        s={s}
        busy={write.running}
        markerNeeded={askMarker}
        counter={counter}
        onAnswer={answer}
        onHandover={handover}
      />
    </Stack>
  );
}

/**
 * One request as a pushed page below the exchange (`/friends/exchange/requests/<id>`, US-SOZ-10, US-SOZ-11, US-QS-32, issue 2050):
 * "Anfragen" and "Verlauf" open it. It shows the state, the facts and the actions that are possible now: accept, decline
 * (optionally with a reason), propose something else, withdraw, and the handover. Both sides see the same state; a finished
 * swap stays with the reason or the cause (P-10). The chevron leads back to the list that holds the request: "Anfragen" while
 * it waits, "Verlauf" once it is finished.
 */
export function RequestPage(props: { api: string; token: Token; swapId: string }) {
  const { api, token, swapId } = props;
  const reload = useInvalidate(ALL_SWAP);
  const load = useCallback((tk: string) => loadSwaps(api, tk), [api]);
  return (
    <EntryPage
      queryKey={SWAPS_KEY}
      token={token}
      load={load}
      find={(data: SwapOverview) =>
        [...data.received, ...data.sent].find((s) => s.swapId === swapId)
      }
      kind={t("entry.request")}
      title={(s) => swapLines(s).title}
      back={(s) => listAddress(s === undefined || isWaiting(s) ? "requests" : "history")}
    >
      {(s) => <RequestBody s={s} api={api} token={token} onWritten={reload} />}
    </EntryPage>
  );
}
