import type { ReactNode } from "react";
import type { QueryKey } from "@tanstack/react-query";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { GuardArea } from "@/shared/patterns/navigation/walk/guard-area/guard-area";
import { useWalkGuard } from "@/shared/patterns/navigation/walk/use-walk-guard";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { EXCHANGE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { useRequest, type Response } from "../../../shared/data";
import table from "../../swap.de.json";
import { EntryPageSkeleton } from "./entry-page.skeleton";

const t = texts(table);

type Token = () => Promise<string | undefined>;

export { listAddress } from "./entry-page.waiting";

/**
 * The frame of a page of the exchange that shows one entry (US-QS-32, issue 2050, HIG: a row opens a pushed page): the chevron back
 * to the list it was opened from, named after the exchange (SG-HEAD-04), the heading that names the plant once the data is
 * there, and below it the states of the load. An entry that is gone says so and offers the way back (P-09, P-10). The heading and
 * the body read one request, so the page asks the server once.
 */
export function EntryPage<Data, Entry>(props: {
  queryKey: QueryKey;
  token: Token;
  load: (token: string) => Promise<Response<Data>>;
  /** The entry the address names, or `undefined` when the data holds none. */
  find: (data: Data) => Entry | undefined;
  /** The heading while the entry is not there (the kind of entry), and the heading of the entry. */
  kind: string;
  title: (entry: Entry) => ReactNode;
  /** The list the chevron leads to; the entry decides when the page may be opened from two lists. */
  back: (entry: Entry | undefined) => string;
  children: (entry: Entry, data: Data) => ReactNode;
}) {
  const { queryKey, token, load, find } = props;
  const loaded = useRequest({ queryKey, token, load });
  const entry = loaded.value === undefined ? undefined : find(loaded.value);
  const back = props.back(entry);
  // The forms of the page report what was typed, and every way off it asks first (SG-FORM-06). A direct link gets the list
  // below, so system Back has an entry to ask on.
  const guarded = useWalkGuard(back);
  return (
    <GuardArea guarded={guarded}>
      <FullView
        title={entry === undefined ? props.kind : props.title(entry)}
        back={{ label: t("entry.back", { title: t("exchange.title") }), to: back }}
      >
        <LoadFrame
          queryKey={queryKey}
          token={token}
          load={load}
          loadingText={t("entry.loading")}
          loadingFallback={<EntryPageSkeleton label={t("entry.loading")} />}
          skeletonAtOnce
        >
          {(data: Data) => {
            const found = find(data);
            return found === undefined ? (
              <EmptySection
                text={t("entry.gone")}
                action={{ label: t("entry.toExchange"), to: EXCHANGE_PATH }}
              />
            ) : (
              props.children(found, data)
            );
          }}
        </LoadFrame>
      </FullView>
    </GuardArea>
  );
}
