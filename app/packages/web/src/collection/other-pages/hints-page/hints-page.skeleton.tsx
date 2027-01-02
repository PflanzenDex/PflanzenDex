import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { MoreHelpSkeleton } from "@/shared/patterns/states/more-help-skeleton/more-help-skeleton";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { CARD } from "../../specimens/cards/parts/parts";

/**
 * Placeholder with the layout of the hints on a phone: title, the quiet line with "Mehr erfahren" below it and two hint cards
 * with their button (US-QS-14, DS-52, DS-53).
 */
export function HintsPageSkeleton({ label, host = false }: { label: string; host?: boolean }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        {!host && <Skeleton className="h-8 w-1/3" />}
        <MoreHelpSkeleton />
        <Columns kind="cards" as="ul">
          {[0, 1].map((i) => (
            <li key={i} aria-hidden="true" className={CARD}>
              <Stack>
                <TextPair>
                  <Skeleton className="h-6 w-full" />
                  <Skeleton className="h-5 w-4/5" />
                </TextPair>
                <Skeleton className="h-11 w-full" />
              </Stack>
            </li>
          ))}
        </Columns>
      </Stack>
    </SkeletonGroup>
  );
}
