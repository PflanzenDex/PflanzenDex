import { MATCH_ANSWER_LATER, MATCH_ANSWER_NO, type MatchEntry } from "@pflanzendex/core";
import { useRef } from "react";
import { Link } from "react-router";
import { useFocusNear } from "@/shared/feedback/undo-row/use-focus-near";
import { Button } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { namedSpecies, nameInText, writtenName } from "@/shared/species-name/species-name";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import table from "../../../../swap.de.json";

const t = texts(table);
const plural = plurals(table);

const germanDate = (d: string) => d.split("-").reverse().join(".");
const sign = (e: MatchEntry, title: string) =>
  t("match.sign", { title, name: e.giverName ?? t("match.someone") });
/** The short name of an offer for the labels of its buttons; the visible line carries both names of the species. */
const entryName = (e: MatchEntry) =>
  sign(e, e.speciesGerman ?? e.speciesLatin ?? t("swap.speciesUnknown"));
/** The visible line of an offer: its species by both names, the scientific one in italics (SG-TYPE-06, issue 2175). */
function entryLine(e: MatchEntry) {
  const species = namedSpecies(e.speciesLatin, e.speciesGerman);
  const title = species ? writtenName(species) : t("swap.speciesUnknown");
  return nameInText(sign(e, title), species);
}

/** What became of the offer, in words (US-TAU-06): nothing is conveyed by color alone (NFR-13). */
const STATE_TEXT: Record<Exclude<MatchEntry["state"], "open">, string> = {
  requested: t("match.entry.state.requested"),
  wish_done: t("match.entry.state.wishDone"),
  unavailable: t("match.entry.state.unavailable"),
};

function EntryRow(props: {
  e: MatchEntry;
  busy: boolean;
  label: string;
  onAct: (e: MatchEntry) => void;
}) {
  const { e, busy } = props;
  const closed = e.state !== "open";
  const act = closed ? t("match.entry.remove") : props.label;
  // The row leaves once its action is saved: the focus goes to what stands in its place, never to the page (issue 3241).
  const button = useRef<HTMLButtonElement>(null);
  useFocusNear(button, true);
  return (
    <li className="border-b border-border py-2 last:border-b-0">
      <TextPair>
        <span>
          {metaParts(
            <>
              {entryLine(e)}
              {` · ${germanDate(e.answeredOn)}`}
            </>,
          )}
        </span>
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
            ref={button}
            variant="plain"
            size="touch"
            // Not `disabled`: the button keeps the focus while its write runs.
            blocked={busy}
            needsNetwork
            aria-label={t("match.entry.act.aria", { action: act, name: entryName(e) })}
            onClick={() => props.onAct(e)}
          >
            {act}
          </Button>
        )}
      </TextPair>
    </li>
  );
}

const BOX = "rounded-lg border border-border p-3";

interface Handlers {
  readonly busy: boolean;
  /**
   * Whether the list carries the action "Diese Karten jetzt ansehen". The end card carries that one action itself while nothing
   * is requested, so it is left out here and no second button has the same job (issue 2769 item 7); the default is to show it.
   */
  readonly laterAction?: boolean;
  readonly onShowLater: () => void;
  readonly onReconsider: (offerId: string) => void;
  readonly onRemove: (offerId: string) => void;
}

function LaterList(props: Handlers & { rows: readonly MatchEntry[] }) {
  const { rows } = props;
  const act = (e: MatchEntry) => props.onRemove(e.offerId);
  // An empty list is one quiet line, no frame and no heading (F-0280, SG-STATE-01). It names the button that fills it (P-09).
  if (rows.length === 0)
    return <EmptySection text={t("match.later.empty", { action: t("match.action.later") })} />;
  return (
    <section aria-labelledby="later-title" className={BOX}>
      <Stack dense>
        <h2 id="later-title" className="m-0 text-base font-semibold">
          {metaParts(plural.counted("match.later.heading", rows.length))}
        </h2>
        {/* One reason line per list (US-QS-30); only an ended offer has an action here. */}
        <NetworkSlot reason={rows.some((e) => e.state !== "open") ? undefined : null}>
          <ul className="m-0 list-none p-0 text-sm">
            {rows.map((e) => (
              <EntryRow key={e.offerId} e={e} busy={props.busy} label="" onAct={act} />
            ))}
          </ul>
        </NetworkSlot>
        {(props.laterAction ?? true) && rows.some((e) => e.card) && (
          <Button variant="tinted" size="touch" onClick={props.onShowLater}>
            {t("match.later.showNow")}
          </Button>
        )}
      </Stack>
    </section>
  );
}

function DeclinedList(props: Handlers & { rows: readonly MatchEntry[] }) {
  const { rows } = props;
  const act = (e: MatchEntry) =>
    e.state === "open" ? props.onReconsider(e.offerId) : props.onRemove(e.offerId);
  if (rows.length === 0)
    return <EmptySection text={t("match.declined.empty", { action: t("match.action.no") })} />;
  return (
    <section aria-labelledby="declined-title" className={BOX}>
      <Stack dense>
        <h2 id="declined-title" className="m-0 text-base font-semibold">
          {metaParts(plural.counted("match.declined.heading", rows.length))}
        </h2>
        <NetworkSlot>
          <ul className="m-0 list-none p-0 text-sm">
            {rows.map((e) => (
              <EntryRow
                key={e.offerId}
                e={e}
                busy={props.busy}
                label={t("match.declined.again")}
                onAct={act}
              />
            ))}
          </ul>
        </NetworkSlot>
      </Stack>
    </section>
  );
}

/**
 * The private lists "Später ansehen" and "Abgelehnt" (US-TAU-06, P-10): every answer stays findable with its date, an
 * offer that ended is marked and removed only by the keeper, and an empty list is one quiet line (F-0280) that names the button
 * which puts a card there (P-09); the help page of the deck says what "Später" and "Ablehnen" do. The giver sees none of it
 * (FR-TAU-02). The end card has no button that leads to "Abgelehnt": the list is in view below it (issue 2769 item 2).
 */
export function AnswerLists(props: Handlers & { entries: readonly MatchEntry[] }) {
  return (
    <Stack>
      <LaterList {...props} rows={props.entries.filter((e) => e.answer === MATCH_ANSWER_LATER)} />
      <DeclinedList {...props} rows={props.entries.filter((e) => e.answer === MATCH_ANSWER_NO)} />
    </Stack>
  );
}
