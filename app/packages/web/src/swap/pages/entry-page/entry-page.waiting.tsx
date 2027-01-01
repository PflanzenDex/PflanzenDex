import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import type { ExchangeEntry } from "@/shared/patterns/navigation/navigation/friends-address";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../swap.de.json";
import { EntryPageSkeleton } from "./entry-page.skeleton";

const t = texts(table);

/** The address of the list a page belongs to: the exchange with the part that holds the entry (`null` = "Meine"). */
export const listAddress = (part: "friends" | "requests" | "history" | null): string =>
  part === null ? EXCHANGE_PATH : `${EXCHANGE_PATH}?part=${part}`;

const PART = { offers: null, "friend-offers": "friends", requests: "requests" } as const;

/**
 * A page of one offer or request until its code is there (US-QS-14, issue 1697): the chevron, the kind of entry as the heading and
 * the shape of the page's own loading state, as `EntryPage` draws them.
 */
export function EntryWaiting({ entry }: { entry: ExchangeEntry }) {
  return (
    <FullView
      fallback
      title={t(entry === "requests" ? "entry.request" : "entry.offer")}
      back={{
        label: t("entry.back", { title: t("exchange.title") }),
        to: listAddress(PART[entry]),
      }}
    >
      <EntryPageSkeleton label={t("entry.loading")} />
    </FullView>
  );
}
