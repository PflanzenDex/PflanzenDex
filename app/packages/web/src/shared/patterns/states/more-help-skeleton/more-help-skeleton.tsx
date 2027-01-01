import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";

/**
 * The picture of `MoreHelp` while its page loads (US-QS-14, DS-52, issue 1697): one line of small text and, 4 px below it,
 * the 44 px row of its summary "Mehr erfahren", so what follows does not move when the text arrives. Decorative, as its
 * lines are: it stands inside the skeleton's group, whose status says that the view loads.
 */
export function MoreHelpSkeleton() {
  return (
    <div data-skeleton="more-help" className="text-sm">
      <TextPair>
        <SkeletonLine className="w-full" />
        <div className="flex min-h-11 items-center">
          <SkeletonLine className="w-28" />
        </div>
      </TextPair>
    </div>
  );
}
