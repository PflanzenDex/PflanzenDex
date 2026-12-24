import type { Species } from "@pflanzendex/core";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { DiscoverArea } from "../../../area-parts/lazy-areas";
import { careProfile } from "../care-profile/care-profile";
import { catalogPicture } from "../catalog-picture/catalog-picture";
import { FullPage, PageContent, type ShownPage, type Token } from "../shown-page/shown-page";

type DiscoverRouteProps = {
  api: string;
  token: Token;
  page: ShownPage | null;
  /** What "Entdecken" takes from the hand-over of the app. */
  h: { choose: (s: Species) => void; searchStart?: string; account?: string };
};

/** The route of "Entdecken" and of its species page, wired like the route of the Sammlung. */
export function DiscoverRoute(props: DiscoverRouteProps) {
  const { api, token, h } = props;
  const split = useIsLg();
  if (props.page && !split)
    return (
      <FullPage api={api} token={token} tab="discover" kind={props.page} onChoose={h.choose} />
    );
  const page = props.page ? (
    <PageContent
      api={api}
      token={token}
      tab="discover"
      kind={props.page}
      onChoose={h.choose}
      embedded
    />
  ) : undefined;
  return (
    <DiscoverArea
      api={api}
      token={token}
      onChoose={h.choose}
      profileSection={careProfile(api, token)}
      profilePicture={catalogPicture(api, token)}
      {...(h.searchStart ? { searchStart: h.searchStart } : {})}
      {...(page ? { page } : {})}
      {...(h.account ? { account: h.account } : {})}
    />
  );
}
