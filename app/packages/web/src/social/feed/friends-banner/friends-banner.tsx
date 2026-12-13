import { localToday, type Banner, type BannerItem } from "@pflanzendex/core";
import { summaryDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { currentTimeZone } from "../../../shared/data";
import { useNewPlants, type Token } from "./use-new-plants";
import { useMarkRead, useMarkReadOnClose } from "./use-mark-read";
import { nameOf } from "../../parts/request-list/request-list";
import { RequestsNotice } from "../requests-notice/requests-notice";
import table from "../../social.de.json";

const t = texts(table);

export const speciesText = (i: BannerItem) =>
  i.speciesGerman ?? i.speciesLatin ?? t("news.speciesUnknown");
export const itemText = (i: BannerItem) =>
  `${nameOf(i.friendName)}: ${i.count} × ${speciesText(i)}`;

/**
 * The headline of what is new (US-SOZ-06): "Freunde haben N neue Pflanzen: …". The banner shows it only with news; the
 * layer on "Heute" writes its own line when only read plants are left.
 */
export function NewPlantsHeadline(props: { news: Banner }) {
  const { news } = props;
  return (
    <p>
      <strong>
        {news.count === 1
          ? t("news.headline.one")
          : t("news.headline.other", { count: news.count })}
      </strong>{" "}
      {news.items.map(itemText).join(", ")}
    </p>
  );
}

/**
 * "Stand" of a copy (US-QS-32, FR-SOZ-03): only for a copy older than today, in calendar days of the keeper's zone; without
 * a network it always shows, with the note about the missing connection, so an old copy stays recognizable. `compact` leaves
 * it out while online, for a place that says "Stand" itself (issue 1157).
 */
export function NewPlantsAsOf(props: { news: Banner; offline: boolean; compact?: boolean }) {
  const { news, offline, compact } = props;
  const zone = currentTimeZone();
  const copyDay = localToday(new Date(news.asOf), zone);
  const today = localToday(new Date(), zone);
  if (!(offline || (!compact && copyDay < today))) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {t("news.asOf", { date: summaryDate(copyDay, today) })}
      {offline ? t("news.offline") : ""}
    </p>
  );
}

/**
 * The line that says when the news count as read (US-SOZ-06, owner decision: no button to mark as read, closing the layer is the
 * mark). Only while a mark can happen: there is something new and a connection (P-10: a line that promises a mark that is not
 * sent would lie).
 */
export function NewPlantsCloseNote(props: { news: Banner; offline: boolean }) {
  if (props.news.count === 0 || props.offline) return null;
  return <p className="text-sm text-muted-foreground">{t("news.closeNote")}</p>;
}

/**
 * "Friends have N new plants: …" (US-SOZ-06), the head of the layer "Neu bei Freunden" of "Freunde": the count and the friends'
 * plants as one line, "Stand" when the copy is older, and the line that closing the layer marks everything as read. There is
 * no "Als gelesen markieren": the mark goes up when the layer closes, to the `asOf` of the copy it showed, so what became
 * visible later stays new (`useMarkReadOnClose`; the layer's content exists only while it is open, so its unmount is the close).
 * What is new is what became visible to me since the last mark (shared, or the friendship started), read through what friends
 * share (P-05); the line names friend and species only. "Stand: gestern" (or "vor 3 Tagen", else the date) tells when an older
 * copy is from; a copy of today has no "Stand", and without a network it always shows, so an old copy stays recognizable
 * (FR-SOZ-03, US-QS-32). Without news (and on the very first visit) nothing is shown. `quiet` keeps a failed load from adding
 * a second error.
 */
function NewPlantsBanner(props: { api: string; token: Token; quiet?: boolean; compact?: boolean }) {
  const { status, offline, banner, news, reload } = useNewPlants(props.api, props.token);
  const mark = useMarkRead({ api: props.api, token: props.token, reload });
  useMarkReadOnClose(mark, true, banner, offline);
  if (status === "error")
    return props.quiet ? null : (
      <p role="status" className="rounded-lg border border-border p-3 text-sm">
        {t("news.loadFailed")}
      </p>
    );
  if (!news) return null;
  return (
    <section aria-label={t("news.label")} className="flex min-w-0 flex-col gap-1">
      <NewPlantsHeadline news={news} />
      <NewPlantsAsOf news={news} offline={offline} {...(props.compact ? { compact: true } : {})} />
      <NewPlantsCloseNote news={news} offline={offline} />
    </section>
  );
}

/**
 * What friends are up to, in one place (US-SOZ-06, US-SOZ-12): the notice about open friendship requests when `requests` is
 * set, then the banner about new plants unless `news` is false ("Heute" shows the new plants as a tile, US-QS-18).
 */
export function FriendsBanner(props: {
  api: string;
  token: Token;
  quiet?: boolean;
  /** Also tell about open friendship requests (US-SOZ-12); the start page does, the page "Freunde" lists them itself. */
  requests?: boolean;
  /** `false` leaves the banner about new plants out (issue 1156). */
  news?: boolean;
  /** The layer "Neu bei Freunden" of "Freunde": no "Stand" while online, the feed below says it (issue 1157). */
  compact?: boolean;
}) {
  return (
    <>
      {props.requests && <RequestsNotice api={props.api} token={props.token} />}
      {props.news !== false && (
        <NewPlantsBanner
          api={props.api}
          token={props.token}
          {...(props.quiet ? { quiet: true } : {})}
          {...(props.compact ? { compact: true } : {})}
        />
      )}
    </>
  );
}
