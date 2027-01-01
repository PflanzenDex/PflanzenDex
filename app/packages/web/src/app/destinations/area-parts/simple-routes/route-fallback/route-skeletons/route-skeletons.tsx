import type { ReactNode } from "react";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { CardPane } from "@/shared/patterns/display/card/card-page/card-page";
import { CardPageSkeleton } from "@/shared/patterns/display/card/card-page/card-page.skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton } from "@/shared/ui/skeleton";
import { FriendsPageBody } from "@/shared/patterns/skeletons/friends-page-body/friends-page-body";
import { FriendCollectionSkeleton } from "@/social";
import { PlantPageSkeleton } from "@/collection";
import { PROFILE_PAGE, ProfileSkeleton } from "@/catalog";
import { PANE_CARD } from "@/shared/patterns/responsive/layer-sheet/layer-host/page-slot/pane-classes";
import table from "./route-skeletons.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * The route's fallback of "Freunde" until its chunk is there (issue 1727): the heading stands at once as the one h1 (its
 * focus waits for the page's own heading), and the page's skeleton waits for the delay (DS-57). The frame and the section
 * are those of the page, so the heading and the blocks sit where they do on the page. The body is `FriendsPageBody`, the
 * one the start frame draws too (issue 2243). The route skeletons live here, not in the modules: they compose the page
 * header, and the modules' barrels must not load it into the start chunk (issue 2243).
 */
export function FriendsRouteSkeleton() {
  return (
    <LayerHost placeholder className="min-h-0">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Stack fill>
          {/* The title is the page's header: in the top bar below lg, where the page puts it (issue 2230). */}
          <PageHeader large fallback title={t("friends.title")} />
          <FriendsPageBody />
        </Stack>
      </section>
    </LayerHost>
  );
}

/**
 * The route's fallback of "Freundes Sammlung" until its chunk is there (issue 1727): the page's header (the title as the one
 * h1 in the top bar below lg, named like the page before the friend's name is known (P-08), with its way back and the devices
 * action, US-QS-32); the action keeps its box from the first frame, and the blocks wait for the delay (DS-57).
 */
export function FriendCollectionRouteSkeleton() {
  return (
    <LayerHost placeholder>
      <FullView
        fallback
        title={t("friendCollection.title")}
        back={{ label: t("friendCollection.back"), to: PATHS.friends }}
        action={
          <div className="h-11 w-24 shrink-0 page-bar:h-9">
            <DelayedSkeleton>
              <Skeleton className="h-full w-full rounded-control" />
            </DelayedSkeleton>
          </div>
        }
      >
        <DelayedSkeleton>
          <FriendCollectionSkeleton label={t("friendCollection.loading")} />
        </DelayedSkeleton>
      </FullView>
    </LayerHost>
  );
}

/**
 * The route's fallback of the page of a plant (`/collection/plant/<id>`) until its chunk is there (US-QS-14, DS-55, issue
 * 1697): the frame of the Sammlung and the page's own shape, which the area and the page keep showing until the plant is there.
 */
export function PlantRouteSkeleton() {
  return (
    <LayerHostFrame>
      <PlantPageSkeleton />
    </LayerHostFrame>
  );
}

/** The frame of the Sammlung around the fallback of a page of its own, as its area draws it. */
export function LayerHostFrame({ children }: { children: ReactNode }) {
  return (
    <LayerHost placeholder className="min-h-0">
      {children}
    </LayerHost>
  );
}

/**
 * The route's fallback of the page of a card (`/collection/card/<species>`, `/discover/card/<species>`) until its chunk is
 * there (US-QS-14, DS-52, issue 1697): the header of the page with its word for the title and the way back of the tab, and the
 * card's own shape, at once because the keeper opened the page (DS-57). From 1024 px the card stands in the pane beside its
 * list, as the page does (US-QS-32, DS-59), and the list stands in its own waiting shape in the column beside it.
 */
export function CardRouteSkeleton({
  tab,
  picture,
  list,
}: {
  tab: "collection" | "discover";
  /** A card of one's own species carries its picture above the fields; a suggestion of "Entdecken" does not. */
  picture: boolean;
  /** The list the card was opened from, in its waiting shape; only from 1024 px it is on the screen with the card. */
  list: ReactNode;
}) {
  const split = useIsLg();
  const { label, onBack } = useParentBack(tab, "card");
  const title = t("card.title");
  const back = { label, onBack };
  const body = <CardPageSkeleton label={t(`card.loading.${tab}`)} picture={picture} />;
  if (split)
    return (
      <LayerHost
        placeholder
        className="min-h-0"
        page={
          <CardPane title={title} back={back} actions={undefined}>
            {body}
          </CardPane>
        }
      >
        {list}
      </LayerHost>
    );
  return (
    <LayerHost placeholder className="min-h-0">
      <FullView fallback title={title} back={back}>
        {body}
      </FullView>
    </LayerHost>
  );
}

/**
 * The route's fallback of the species profile (`/discover/species/:id`) until its chunk is there (issue 1727): the frame
 * and the column the profile is shown in, with the profile's own skeleton inside, so nothing changes size when the page
 * arrives. The skeleton waits for the delay like every skeleton (DS-57), so a fast load draws nothing. The profile has no
 * heading before its name is known, so the fallback has none either (moved here from the module, issue 2243). From 1024 px
 * the card stands in the pane of the frame, where the page will be beside its list (US-QS-32, DS-59), and the column of the
 * list stays free, so nothing of the page moves when the area arrives.
 */
export function ProfileRouteSkeleton() {
  const split = useIsLg();
  // In the pane the card has no padding and the skeleton has the two parts of the profile there: the title bar and the
  // region under it (US-QS-32, DS-59); on a page of its own there is no card (US-QS-15, issue 3071).
  const card = (
    <DelayedSkeleton>
      {split ? (
        <div className={PANE_CARD}>
          <ProfileSkeleton pane picture />
        </div>
      ) : (
        <div className={PROFILE_PAGE}>
          <ProfileSkeleton picture />
        </div>
      )}
    </DelayedSkeleton>
  );
  return (
    <LayerHost
      placeholder
      className="min-h-0"

      {...(split ? { page: card } : {})}
    >
      {split ? null : card}
    </LayerHost>
  );
}
