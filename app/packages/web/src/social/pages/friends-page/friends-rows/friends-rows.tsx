import type { ReactNode } from "react";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import {
  EXCHANGE_PATH,
  MATCH_PATH,
  friendsPageAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { nameOf } from "../../../parts/request-list/request-list";
import type { RequestUndo } from "../use-request-undo";
import type { Count } from "../friends-page-data/friends-page-data";
import table from "../../../social.de.json";

const tx = texts(table);
const px = plurals(table);

/** The address of each page that a row of "Freunde" opens (US-QS-32, SG-NAV-04, HIG: a list is a pushed page). */
export const FRIENDS_PAGE = {
  requests: friendsPageAddress("requests"),
  news: friendsPageAddress("news"),
  sharing: friendsPageAddress("sharing"),
  help: friendsPageAddress("help"),
} as const;

/**
 * The meta line of a counted row: what the count counts, in words ("2 warten auf deine Antwort"), because a bare number does
 * not name its thing (SG-LIST-05). Calm mode (`undefined`) shows no line (US-ACH-08); a count that failed reads "unbekannt"
 * and is never a 0 (P-08, P-10).
 */
export function countMeta(count: Count | undefined, say: (n: number) => string): ReactNode {
  if (count === undefined) return undefined;
  return count === "unknown" ? tx("friendsPage.count.unknown") : say(count);
}

/**
 * The line of the requests row: how many wait for my answer and how many I sent (US-SOZ-02 SR-8). Only the counts that are not
 * zero are named; with none the row says so (P-09).
 */
export const requestsMeta = (waiting: number, sent = 0): string => {
  if (waiting === 0 && sent === 0) return tx("friendsPage.requests.none");
  if (sent === 0) return px.counted("friendsPage.requests.waiting", waiting);
  if (waiting === 0) return px.counted("friendsPage.requests.sent", sent);
  return tx("friendsPage.requests.both", {
    waiting: px.counted("friendsPage.requests.waiting", waiting),
    sent: px.counted("friendsPage.requests.sent", sent),
  });
};

/** The line of the news row: how many new plants friends have (US-SOZ-06). */
export const newsMeta = (n: number) =>
  n === 0 ? tx("friendsPage.news.none") : px.counted("friendsPage.news.plants", n);

const offersMeta = (n: number) =>
  n === 0 ? tx("friendsPage.exchange.none") : px.counted("friendsPage.exchange.offers", n);
const matchMeta = (n: number) =>
  n === 0 ? tx("friendsPage.match.none") : px.counted("friendsPage.match.cards", n);

/**
 * The counted rows on top (issue 2419): the requests that wait for my answer and the new plants of friends; each opens its
 * page (SG-NAV-04). Above stand the results of the undo window (US-SOZ-02 SR-9, SR-11): "Gesendet · Rückgängig" after a send,
 * the name of a withdrawn request after a withdraw. A result is a row of its own, so its undo button is not nested in a link.
 */
export function CountedRows(props: {
  /** `undefined` in calm mode: the rows show their names without counts (US-ACH-08). */
  requests: number | undefined;
  sent: number;
  news: Count | undefined;
  requestUndo: RequestUndo;
}) {
  const { requestUndo } = props;
  return (
    <GroupedList>
      {requestUndo.undo.held.map((h) => (
        <li key={h.key} className="px-4 py-3">
          <UndoRow
            result={h.result}
            subject={tx("outgoing.to", { name: nameOf(h.item.otherName) })}
            onUndo={h.undoable ? () => requestUndo.withdraw(h.item, h.index) : undefined}
            busy={requestUndo.busy}
          />
        </li>
      ))}
      <GroupedRow
        to={FRIENDS_PAGE.requests}
        title={tx("layers.requests")}
        meta={countMeta(props.requests, (n) => requestsMeta(n, props.sent))}
      />
      <GroupedRow
        to={FRIENDS_PAGE.news}
        title={tx("layers.news")}
        meta={countMeta(props.news, newsMeta)}
      />
    </GroupedList>
  );
}

/** The lock of the exchange as its rows say it (US-ONB-05): what the function is for and what is missing, one sentence each. */
export type ExchangeLock = { purpose?: string | undefined; condition: string };

/** The two sentences of a locked row (SG-STATE-04): what it does, then the condition. */
const lockLines = (purpose: string | undefined, condition: string) => ({
  ...(purpose ? { body: purpose } : {}),
  ...(condition ? { meta: condition } : {}),
});

/**
 * The rows of the exchange (US-QS-20): the open offers of friends and the offers that match the wishlist. While the exchange
 * is locked the address shows the lock page (US-ONB-05); each row then says what it is for and the condition of `lock`
 * instead of a count.
 */
export function ExchangeRows(props: {
  offers: Count | undefined;
  matching: Count | undefined;
  lock?: ExchangeLock | undefined;
}) {
  const { lock } = props;
  return (
    <GroupedList>
      <GroupedRow
        to={EXCHANGE_PATH}
        title={tx("friendsPage.exchange")}
        {...(lock
          ? lockLines(lock.purpose, lock.condition)
          : { meta: countMeta(props.offers, offersMeta) })}
      />
      <GroupedRow
        to={MATCH_PATH}
        title={tx("friendsPage.match")}
        {...(lock
          ? lockLines(tx("friendsPage.match.purpose"), lock.condition)
          : { meta: countMeta(props.matching, matchMeta) })}
      />
    </GroupedList>
  );
}

/**
 * The row "Was Freunde sehen" (US-SOZ-04, F-0249): the count in every state ("0 von 2 Pflanzen geteilt"); "Alles privat" names
 * the switch only while it is on, and then the count stays, as paused (SG-COPY-03).
 */
export function SharingRow(props: { choice: string; everythingPrivate: boolean }) {
  return (
    <GroupedList>
      <GroupedRow
        to={FRIENDS_PAGE.sharing}
        title={tx("layers.sharing")}
        meta={
          props.everythingPrivate
            ? tx("friendsPage.sharing.paused", { choice: props.choice })
            : props.choice
        }
      />
    </GroupedList>
  );
}

/** The one line of help and its row: the explanation of friends and sharing is a page of its own (US-QS-20, DS-61). */
export function HelpRow() {
  return (
    <GroupedList footer={tx("friendsPage.help")}>
      <GroupedRow to={FRIENDS_PAGE.help} title={tx("layers.help")} />
    </GroupedList>
  );
}
