import { localToday, type Banner as FriendNews, type BannerItem } from "@pflanzendex/core";
import { summaryDate } from "@/shared/lib/format";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import { currentTimeZone } from "../../../shared/data";
import { useNewPlants, type Token } from "./use-new-plants";
import { useMarkRead, useMarkReadOnClose } from "./use-mark-read";
import { nameOf } from "../../parts/request-list/request-list";
import { RequestsNotice } from "../requests-notice/requests-notice";
import { MarkFailureNotice } from "./mark-failure-notice/mark-failure-notice";
import table from "../../social.de.json";

const t = texts(table);

const speciesText = (i: BannerItem) =>
  i.speciesGerman ?? i.speciesLatin ?? t("news.speciesUnknown");
const itemText = (i: BannerItem) => `${nameOf(i.friendName)}: ${i.count} × ${speciesText(i)}`;

/**
 * The headline of what is new (US-SOZ-06): "Freunde haben N neue Pflanzen: …". The banner shows it only with news; the
 * layer on "Heute" writes its own line when only read plants are left.
 */
export function NewPlantsHeadline(props: { news: FriendNews }) {
  const { news } = props;
  return (
    <p>
      <strong>
        {news.count === 1
          ? t("news.headline.one")
          : t("news.headline.other", { count: news.count })}
      </strong>{" "}
      {nameInText(
        news.items.map(itemText).join(", "),
        news.items.flatMap((i) => namedSpecies(i.speciesLatin, i.speciesGerman) ?? []),
      )}
    </p>
  );
}

/**
 * "Stand" of a copy (US-QS-32, FR-SOZ-03): only for a copy older than today, in calendar days of the keeper's zone; without
 * a network it always shows, with the note about the missing connection, so an old copy stays recognizable.
 */
export function NewPlantsAsOf(props: { news: FriendNews; offline: boolean }) {
  const { news, offline } = props;
  const zone = currentTimeZone();
  const copyDay = localToday(new Date(news.asOf), zone);
  const today = localToday(new Date(), zone);
  if (!(offline || copyDay < today)) return null;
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
export function NewPlantsCloseNote(props: { news: FriendNews; offline: boolean }) {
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
function NewPlantsBanner(props: { api: string; token: Token; quiet?: boolean }) {
  const { status, offline, banner, news, reload } = useNewPlants(props.api, props.token);
  const mark = useMarkRead({ api: props.api, token: props.token, reload });
  useMarkReadOnClose(mark, true, banner, offline);
  if (status === "error")
    return props.quiet ? null : (
      <Banner variant="error" action={{ label: t("news.retry"), onClick: reload }}>
        {t("news.loadFailed")}
      </Banner>
    );
  return (
    <>
      <MarkFailureNotice />
      {news ? (
        <section aria-label={t("news.label")} className="min-w-0">
          <TextPair>
            <NewPlantsHeadline news={news} />
            <NewPlantsAsOf news={news} offline={offline} />
            <NewPlantsCloseNote news={news} offline={offline} />
          </TextPair>
        </section>
      ) : null}
    </>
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
}) {
  return (
    <>
      {props.requests && <RequestsNotice api={props.api} token={props.token} />}
      {props.news !== false && (
        <NewPlantsBanner
          api={props.api}
          token={props.token}
          {...(props.quiet ? { quiet: true } : {})}
        />
      )}
    </>
  );
}
