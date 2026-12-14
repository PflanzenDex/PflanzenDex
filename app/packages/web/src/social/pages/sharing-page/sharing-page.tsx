import { useRef } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { hasSwitches } from "../../parts/sharing-panel/sharing-panel";
import { FriendsSubPage, type Token } from "../friends-subpage/friends-subpage";
import { SharingPreview } from "../friends-page/friend-layers/sharing-preview/sharing-preview";
import { SharingWithPhotos } from "../friends-page/friend-layers/sharing-with-photos/sharing-with-photos";
import table from "../../social.de.json";

const tx = texts(table);

/**
 * The page "Was Freunde sehen" below "Freunde" (US-SOZ-04, US-QS-20, US-QS-32, HIG: a list is a pushed page): a switch for each
 * plant, the bulk actions and the preview of what friends see. Everything is private until the keeper shares it (P-05).
 */
export function SharingPage(props: { api: string; token: Token }) {
  const { api, token } = props;
  // "Pflanzen teilen" of the empty preview leads to the first switch above it (P-09); a keeper without plants has none.
  const switches = useRef<HTMLDivElement>(null);
  return (
    <FriendsSubPage
      title={tx("layers.sharing")}
      headingId="friends-sharing-title"
      api={api}
      token={token}
    >
      {(data, reload) => {
        const onShare = hasSwitches(data.specimens)
          ? () => switches.current?.querySelector<HTMLElement>('[role="switch"]')?.focus()
          : undefined;
        return (
          <div className="flex min-w-0 flex-col gap-6">
            <div ref={switches}>
              <SharingWithPhotos data={data} api={api} token={token} onWritten={reload} />
            </div>
            <SharingPreview api={api} token={token} {...(onShare ? { onShare } : {})} />
          </div>
        );
      }}
    </FriendsSubPage>
  );
}
