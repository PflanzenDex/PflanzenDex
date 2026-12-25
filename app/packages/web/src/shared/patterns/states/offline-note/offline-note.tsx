import { useAnnounce } from "@/shared/platform/announcer/context";
import { useOnline } from "@/shared/platform/browser/network";
import { useNetworkNeeds } from "@/shared/platform/browser/network-need/network-need.scope";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { Banner } from "../banner/banner";
import table from "./offline-note.de.json";

const t = texts(table);

/** What the announcer says once when the device goes offline (DS-69, SG-FEED-04): the title and the body of the note. */
export const OFFLINE_ANNOUNCEMENT = t("offline.announce");

export type OfflineNoteProps = {
  /**
   * `top` is the full note at the top of the content (the shell's `TopBanner`): a polite status that the announcer says once.
   * `sheet` is the short one-line note under the title of an open sheet or layer: it is no live region, so nothing is said twice.
   */
  where: "top" | "sheet";
  /** Spacing of the place it stands in; the note itself is always in the flow. */
  className?: string | undefined;
};

/**
 * The offline note, one piece for both places (SG-STATE-05, SG-FEED-02, DS-54, issue 1866): it says that the device is offline
 * as long as it lasts (US-QS-14, P-09, P-10). At the top of the content the shell shows the full note under the top bar:
 * what the state means, in a title and a body. With a sheet or layer open the sheet covers the first one, so a short note
 * of one line stands in the flow at the top of the sheet's scrolling content, under its title (owner decision 2026-12-14,
 * Apple HIG: status is part of the interface, never a floating overlay; the sheet variant is one line, owner decision
 * of issue 1866). It is part of the flow, so it covers no control; at the scroll top it moves the content down by its
 * height, and while the content is scrolled the browser keeps the visible rows in place (scroll anchoring, SG-FEED-05).
 *
 * A note of the announcer (a buffered write, its delivery, US-QS-10) takes the place of the offline text at the top, so one
 * thing is said once and by one note (SG-FEED-02). At the top it shows also while the device is online, until its sender
 * takes it away; in a sheet only the offline state shows, and it shows the short line, never the note of the announcer.
 *
 * The line agrees with the actions of the sheet (US-QS-32, P-10, issue 3223). It says that changes wait only where the
 * sheet holds a write that is kept and sent later, and nothing in it needs a connection or is sent past the outbox.
 * Every other sheet says just that the device is offline; a control that needs a connection gives the reason itself. A
 * form that says the reason in its bar, under the title, has no note.
 */
export function OfflineNote({ where, className }: OfflineNoteProps) {
  const online = useOnline();
  const note = useAnnounce()?.note ?? null;
  const needs = useNetworkNeeds();
  if (where === "sheet") {
    if (online || needs.bar > 0) return null;
    const waits = needs.kept > 0 && needs.control === 0 && needs.direct === 0;
    // A note is not a live region: the shell announces the state once (TopBanner), and a sheet adds no second reading.
    return (
      // One line: the icon and the text share their middle, not the top edge that a title and a body need.
      <Banner variant="warning" role="note" className={cn("items-center", className)}>
        {t(waits ? "offline.short" : "offline.state")}
      </Banner>
    );
  }
  if (online && note === null) return null;
  return (
    <Banner
      variant={note !== null && online ? "info" : "warning"}
      {...(note === null ? { title: t("offline.title") } : {})}
      className={className}
    >
      {note ?? t("offline.body")}
    </Banner>
  );
}
