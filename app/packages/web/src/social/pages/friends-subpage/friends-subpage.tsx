import type { ReactNode } from "react";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useInvalidate } from "../../../shared/data";
import { loadFriends, type FriendsData } from "../../api/friends-api";
import table from "../../social.de.json";

const tx = texts(table);

/** The cached read of the friends page; a friend's page that ends a friendship reloads it (US-QS-32). */
export const FRIENDS_KEY = ["social", "friends"] as const;
/** The cached read of the pages below "Freunde": under `FRIENDS_KEY`, so one write reloads them all (P-10). */
export const FRIENDS_LISTS_KEY = [...FRIENDS_KEY, "lists"] as const;

export type Token = () => Promise<string | undefined>;

/**
 * The frame of a page below "Freunde" (US-QS-32, SG-NAV-04, HIG: a list of people or a read topic is a pushed page): the
 * chevron "Zurück zu Freunde", the one heading, and the data of the friends loaded under it, with the skeleton, the error and
 * the retry of every page (P-10). `children` gets the data and `reload`, which a write calls so every part reads again.
 */
export function FriendsSubPage(props: {
  title: string;
  headingId: string;
  api: string;
  token: Token;
  children: (data: FriendsData, reload: () => void) => ReactNode;
}) {
  const { api } = props;
  const reload = useInvalidate(FRIENDS_KEY);
  const load = (t: string) => loadFriends(api, t);
  return (
    <FullView
      title={props.title}
      headingId={props.headingId}
      back={{ label: tx("friendsPage.back"), to: PATHS.friends }}
    >
      <LoadFrame
        queryKey={FRIENDS_LISTS_KEY}
        token={props.token}
        load={load}
        loadingText={tx("subpage.loading")}
        loadingFallback={<SubPageSkeleton label={tx("subpage.loading")} />}
      >
        {(data: FriendsData) => props.children(data, reload)}
      </LoadFrame>
    </FullView>
  );
}

/** The shape of a page below "Freunde" while it loads: a group of three rows (DS-52). */
function SubPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </Stack>
    </SkeletonGroup>
  );
}
