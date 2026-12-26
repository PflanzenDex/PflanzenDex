import { DeckView } from "../deck-view/deck-view";
import table from "../discover.de.json";
import { texts } from "@/shared/lib/text-rules/texts";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { NO_NOTE, type DeckNoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";

const t = texts(table);

/**
 * Discover (US-ENT-01, US-ENT-12): species of the catalog that the keeper neither owns nor has a wish for, one at a time as a
 * card of a stack that goes on as long as the catalog has one. The stack of the account is kept outside the page, so a tab
 * switch or the page of a card shows the same card again.
 */
export function DiscoverPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  /** The destination Entdecken shows the page below its title: no heading of its own (US-QS-14). */
  embedded?: boolean;
  /** Only species of this light zone 2 to 4 (US-ENT-07, "Discover for <zone>" from the buffer warning). */
  zone?: number;
  /** The host of the calm gesture note above the card stack (US-ENT-01, US-ONB-07); the app wires it. Absent: no note. */
  noteHost?: DeckNoteHost;
  /**
   * The signed-in account (US-ENT-12): its stack is its own and the unfiltered one is kept on this device, so it opens at
   * the card it showed, never at a card of another account. Absent: nothing is kept or read.
   */
  account?: string;
}) {
  const { api, token, embedded, zone, account } = props;
  const withNote = props.noteHost ?? NO_NOTE;
  return (
    <section
      {...(embedded
        ? { "aria-label": t("page.suggestions") }
        : { "aria-labelledby": "discover-title" })}
      className="flex min-w-0 flex-1 flex-col"
    >
      {embedded ? null : <PageHeader large headingId="discover-title" title={t("page.title")} />}
      {/* The host asks for the note while the stack loads, so the two requests run side by side (US-ENT-01). */}
      {withNote(({ note, decided }) => (
        <DeckView
          key={`${account ?? ""}:${zone ?? "all"}`}
          api={api}
          token={token}
          account={account}
          zone={zone}
          note={note}
          onDecided={decided}
        />
      ))}
    </section>
  );
}
