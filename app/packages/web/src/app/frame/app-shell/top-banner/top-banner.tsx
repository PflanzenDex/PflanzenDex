import { useEffect } from "react";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useOnline } from "@/shared/platform/browser/network";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../app-shell.de.json";

const t = texts(table);

/**
 * The one banner at the top of the content, under the top bar (SG-STATE-05, SG-FEED-02, DS-54): it says that the device is
 * offline and what that means, as long as it lasts (US-QS-14, P-09, P-10). It is part of the flow, so it covers nothing;
 * at the scroll top it moves the content down by its height, and while the page is scrolled the browser keeps the
 * visible rows in place (scroll anchoring, SG-FEED-05). The state is announced once when it begins (DS-69, SG-FEED-04).
 * A note of the announcer (a buffered write, its delivery, US-QS-10) takes the place of the offline text, so one thing is
 * said once and by one banner (SG-FEED-02); the note shows also while the device is online, until its sender takes it away.
 */
export function TopBanner() {
  const online = useOnline();
  const announcer = useAnnounce();
  const announce = announcer?.announce;
  useEffect(() => {
    if (!online) announce?.(t("offline.announce"));
  }, [online, announce]);
  const note = announcer?.note ?? null;
  if (online && note === null) return null;
  return (
    <div className="min-w-0 px-4 pt-4 md:px-6 md:pt-6 xl:px-10">
      {note !== null ? (
        <Banner variant={online ? "info" : "warning"}>{note}</Banner>
      ) : (
        <Banner variant="warning" title={t("offline.title")}>
          {t("offline.body")}
        </Banner>
      )}
    </div>
  );
}
