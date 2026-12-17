import { useAnnounce } from "@/shared/platform/announcer/context";
import { useOnline } from "@/shared/platform/browser/network";
import { texts } from "@/shared/lib/text-rules/texts";
import { Banner } from "../banner/banner";
import table from "./offline-note.de.json";

const t = texts(table);

/** What the announcer says once when the device goes offline (DS-69, SG-FEED-04): the title and the body of the note. */
export const OFFLINE_ANNOUNCEMENT = t("offline.announce");

export type OfflineNoteProps = {
  /**
   * `top` is the note at the top of the content (the shell's `TopBanner`): a polite status that the announcer says once.
   * `sheet` is the same note under the title of an open sheet or layer: it is no live region, so nothing is said twice.
   */
  where: "top" | "sheet";
  /** Spacing of the place it stands in; the note itself is always in the flow. */
  className?: string | undefined;
};

/**
 * The offline note, one piece for both places (SG-STATE-05, SG-FEED-02, DS-54, issue 1866): it says that the device is offline and
 * what that means, as long as it lasts (US-QS-14, P-09, P-10). At the top of the content the shell shows it under the top
 * bar; with a sheet or layer open the same note stands in the flow at the top of the sheet's scrolling content, under its
 * title, because the sheet covers the first one (owner decision 2026-12-14, Apple HIG: status is part of the interface,
 * never a floating overlay). It is part of the flow, so it covers no control; at the scroll top it moves the content down by
 * its height, and while the content is scrolled the browser keeps the visible rows in place (scroll anchoring, SG-FEED-05).
 *
 * A note of the announcer (a buffered write, its delivery, US-QS-10) takes the place of the offline text, so one thing is said
 * once and by one note (SG-FEED-02). At the top it shows also while the device is online, until its sender takes it away; in
 * a sheet only the offline state shows.
 */
export function OfflineNote({ where, className }: OfflineNoteProps) {
  const online = useOnline();
  const note = useAnnounce()?.note ?? null;
  const top = where === "top";
  if (online && !(top && note !== null)) return null;
  return (
    <Banner
      variant={note !== null && online ? "info" : "warning"}
      {...(note === null ? { title: t("offline.title") } : {})}
      // A note is not a live region: the shell announces the state once (TopBanner), and a sheet adds no second reading.
      {...(top ? {} : { role: "note" })}
      className={className}
    >
      {note ?? t("offline.body")}
    </Banner>
  );
}
