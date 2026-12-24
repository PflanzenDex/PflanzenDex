import { useRef } from "react";
import { Link } from "react-router";
import { PRIVACY_SWITCH_ADDRESS } from "@/account";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { buttonVariants } from "@/shared/ui/button";
import { hasSwitches } from "../../parts/sharing-panel/sharing-panel";
import { FriendsSubPage, type Token } from "../friends-subpage/friends-subpage";
import {
  SharingPreviewCard,
  useSharingPreview,
} from "../friends-page/friend-layers/sharing-preview/sharing-preview";
import { SharingWithPhotos } from "../friends-page/friend-layers/sharing-with-photos/sharing-with-photos";
import { OtherShares } from "./other-shares/other-shares";
import table from "../../social.de.json";

const tx = texts(table);

/** While "Alles privat" is on: what it means for this page, and the way to the switch (P-09, F-0373). */
function PausedNote() {
  return (
    <p role="status" className="text-sm text-muted-foreground">
      <ControlRow as="span">
        {tx("preview.everythingPrivate")}
        <Link
          to={PRIVACY_SWITCH_ADDRESS}
          className={buttonVariants({ variant: "plain", size: "sm" })}
        >
          {tx("preview.toSettings")}
        </Link>
      </ControlRow>
    </p>
  );
}

/**
 * The page "Was Freunde sehen" below "Freunde" (US-SOZ-04, US-QS-20, US-QS-32, Q-147, HIG: a list is a pushed page): the plants
 * with a switch each and the bulk actions, the other shares (devices, wishes, offers) with the way to their setting, and the
 * preview of what friends see. Everything is private until the keeper shares it (P-05); while "Alles privat" is on the page
 * says so and dims the plants, and the choices stay stored.
 */
export function SharingPage(props: { api: string; token: Token }) {
  const { api, token } = props;
  // "Pflanzen teilen" of the empty preview leads to the first switch above it (P-09); a keeper without plants has none.
  const switches = useRef<HTMLDivElement>(null);
  const preview = useSharingPreview(api, token);
  const paused = preview.value?.everythingPrivate === true;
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
          <PageSections>
            {paused && <PausedNote />}
            <div ref={switches}>
              <SharingWithPhotos
                data={data}
                api={api}
                token={token}
                paused={paused}
                onWritten={reload}
              />
            </div>
            <OtherShares />
            <SharingPreviewCard
              api={api}
              token={token}
              preview={preview}
              {...(onShare ? { onShare } : {})}
            />
          </PageSections>
        );
      }}
    </FriendsSubPage>
  );
}
