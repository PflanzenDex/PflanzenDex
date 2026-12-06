import { MATCH_ANSWER_LATER, MATCH_ANSWER_NO, type MatchEntry } from "@pflanzendex/core";
import { Link } from "react-router";
import { Button } from "@/shared/ui/button";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../swap.de.json";

const t = texts(table);
const plural = plurals(table);

const germanDate = (d: string) => d.split("-").reverse().join(".");
const entryName = (e: MatchEntry) =>
  `${e.speciesGerman ?? e.speciesLatin ?? "Art unbekannt"} von ${e.giverName ?? "einem Freund"}`;

/** What became of the offer, in words (US-TAU-06): nothing is conveyed by color alone (NFR-13). */
const STATE_TEXT: Record<Exclude<MatchEntry["state"], "open">, string> = {
  requested: "Schon angefragt, du findest sie unter Anfragen.",
  wish_done: "Wunsch erledigt: Das Angebot kommt nicht mehr in den Stapel.",
  unavailable:
    "Nicht mehr verfügbar: Das Angebot wurde zurückgezogen oder vergeben, oder die Freundschaft endete.",
};

function EntryRow(props: {
  e: MatchEntry;
  busy: boolean;
  label: string;
  onAct: (e: MatchEntry) => void;
}) {
  const { e, busy } = props;
  const closed = e.state !== "open";
  return (
    <li className="grid gap-1 border-b border-border py-2 last:border-b-0">
      <span>{metaParts(`${entryName(e)} · ${germanDate(e.answeredOn)}`)}</span>
      {closed && <span className="text-muted-foreground">{STATE_TEXT[e.state]}</span>}
      {e.state === "requested" && (
        <Button asChild variant="plain" size="touch">
          <Link
            to={`${EXCHANGE_PATH}?part=requests`}
            aria-label={t("match.entry.requests.aria", { name: entryName(e) })}
          >
            {t("match.entry.requests")}
          </Link>
        </Button>
      )}
      {(closed || props.label) && (
        <Button
          variant="plain"
          size="touch"
          disabled={busy}
          aria-label={`${closed ? "Aus der Liste entfernen" : props.label}: ${entryName(e)}`}
          onClick={() => props.onAct(e)}
        >
          {closed ? "Aus der Liste entfernen" : props.label}
        </Button>
      )}
    </li>
  );
}

const BOX = "grid gap-2 rounded-lg border border-border p-3";

/** The id of the heading of the list "Abgelehnt": the end card scrolls to it and moves the focus there (F-0283). */
export const DECLINED_TITLE = "declined-title";

interface Handlers {
  readonly busy: boolean;
  readonly onShowLater: () => void;
  readonly onReconsider: (offerId: string) => void;
  readonly onRemove: (offerId: string) => void;
}

function LaterList(props: Handlers & { rows: readonly MatchEntry[] }) {
  const { rows } = props;
  const act = (e: MatchEntry) => props.onRemove(e.offerId);
  // An empty list is one quiet line, no frame and no heading (F-0280, SG-STATE-01): what "Später" does is in the help of the deck.
  if (rows.length === 0) return <EmptySection text={t("match.later.empty")} />;
  return (
    <section aria-labelledby="later-title" className={BOX}>
      <h2 id="later-title" className="m-0 text-base font-semibold">
        {metaParts(plural.counted("match.later.heading", rows.length))}
      </h2>
      <ul className="m-0 list-none p-0 text-sm">
        {rows.map((e) => (
          <EntryRow key={e.offerId} e={e} busy={props.busy} label="" onAct={act} />
        ))}
      </ul>
      {rows.some((e) => e.card) && (
        <Button variant="tinted" size="touch" onClick={props.onShowLater}>
          Diese Karten jetzt ansehen
        </Button>
      )}
    </section>
  );
}

function DeclinedList(props: Handlers & { rows: readonly MatchEntry[] }) {
  const { rows } = props;
  const act = (e: MatchEntry) =>
    e.state === "open" ? props.onReconsider(e.offerId) : props.onRemove(e.offerId);
  if (rows.length === 0) return <EmptySection text={t("match.declined.empty")} />;
  return (
    <section aria-labelledby={DECLINED_TITLE} className={BOX}>
      {/* The end card moves the focus here when it opens the list (`tabIndex`, SC 2.4.3). */}
      <h2
        id={DECLINED_TITLE}
        tabIndex={-1}
        className="m-0 text-base font-semibold focus:outline-none"
      >
        {metaParts(plural.counted("match.declined.heading", rows.length))}
      </h2>
      <ul className="m-0 list-none p-0 text-sm">
        {rows.map((e) => (
          <EntryRow key={e.offerId} e={e} busy={props.busy} label="Wieder ansehen" onAct={act} />
        ))}
      </ul>
    </section>
  );
}

/**
 * The private lists "Später ansehen" and "Abgelehnt" (US-TAU-06, P-10): every answer stays findable with its date, an
 * offer that ended is marked and removed only by the keeper, and an empty list is one quiet line (F-0280); the help of the deck says what "Später" and "Ablehnen" do (P-09). The giver
 * sees none of it (FR-TAU-02).
 */
export function AnswerLists(props: Handlers & { entries: readonly MatchEntry[] }) {
  return (
    <div className="grid gap-3">
      <LaterList {...props} rows={props.entries.filter((e) => e.answer === MATCH_ANSWER_LATER)} />
      <DeclinedList {...props} rows={props.entries.filter((e) => e.answer === MATCH_ANSWER_NO)} />
    </div>
  );
}
