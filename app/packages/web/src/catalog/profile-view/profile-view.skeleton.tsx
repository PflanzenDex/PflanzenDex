import { Fragment, type ReactNode } from "react";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  PANE_BAR,
  PANE_BODY,
} from "@/shared/patterns/responsive/layer-sheet/layer-host/page-slot/pane-classes";
import table from "./profile-view.de.json";

const t = texts(table);

/** The photo and the badge: the 4:3 box of a wired picture (SG-PHOTO-01), else the 48 px slot. */
function IdentitySkeleton({ picture }: { picture: boolean }) {
  return (
    <ControlRow>
      <Skeleton
        className={picture ? "aspect-[4/3] w-full rounded-tile" : "size-12 shrink-0 rounded-xl"}
      />
      <Skeleton className="h-6 w-28 self-start rounded-pill" />
    </ControlRow>
  );
}

/** The action bar with its buttons, then the facts in a tab strip with their rows. */
function ActionsAndFactsSkeleton() {
  return (
    <>
      <ControlRow>
        <Skeleton className="h-11 w-full sm:w-52" />
        <Skeleton className="h-11 w-full sm:w-52" />
      </ControlRow>
      <Stack>
        <Skeleton className="h-[52px] w-full rounded-2xl" />
        <Columns kind="terms">
          {Array.from({ length: 6 }, (_, i) => (
            <Fragment key={i}>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-5 w-full" />
            </Fragment>
          ))}
        </Columns>
      </Stack>
    </>
  );
}

/**
 * Placeholder with the layout of the species profile (DS-52, DS-53), as `SpeciesProfile` lays it out: the way back beside
 * the name, the photo and the badge, the action bar with its buttons, then the facts in a tab strip with their rows. The
 * boxes keep the heights of the loaded parts (44 px way back, 32 px title, 48 px photo slot or the 4:3 box of a wired
 * `picture`, 44 px buttons, 52 px tab strip).
 * In the side pane (`pane`, US-QS-32) the profile has two parts, and so has the skeleton: the title bar (44 px way back and
 * a 24 px title in the bar's own row) and the region under it, with the classes of the real parts, so nothing moves when
 * the profile arrives. A line of the page (`notice`, a saved proposal) stands first in the region, as on the loaded page, so
 * it is there while the profile loads (issue 2962). It shows after the delay of DS-57 (issue 1726): a profile that arrives
 * sooner shows no skeleton and no status. The route's fallback of the profile (`ProfileRouteSkeleton`) is in the app's route
 * fallbacks (issue 2243). `headless`: the page shows its real header above the skeleton, which then draws none (US-QS-34).
 */
export function ProfileSkeleton(props: {
  pane?: boolean;
  notice?: ReactNode;
  picture?: boolean;
  headless?: boolean;
}) {
  const identity = <IdentitySkeleton picture={props.picture === true} />;
  if (props.pane) {
    return (
      <DelayedSkeleton>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {!props.headless && (
            <div data-pane-bar className={PANE_BAR}>
              <div className="flex min-h-[44px] w-full min-w-0 flex-col justify-center">
                <ControlRow nowrap>
                  <span aria-hidden="true" className="block size-11 shrink-0" />
                  <Skeleton className="h-6 max-w-full grow" />
                </ControlRow>
              </div>
            </div>
          )}
          <div data-pane-body className={cn(PANE_BODY, "overflow-hidden")}>
            <Stack>
              {props.notice}
              <SkeletonGroup label={t("loading")}>
                <Stack>
                  {identity}
                  <ActionsAndFactsSkeleton />
                </Stack>
              </SkeletonGroup>
            </Stack>
          </div>
        </div>
      </DelayedSkeleton>
    );
  }
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={t("loading")} className="min-w-0">
        <Stack>
          <Stack dense>
            {!props.headless && (
              <ControlRow>
                <span aria-hidden="true" className="block size-11 shrink-0" />
                <Skeleton className="h-8 max-w-full grow basis-[230px]" />
              </ControlRow>
            )}
            {identity}
          </Stack>
          <ActionsAndFactsSkeleton />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
