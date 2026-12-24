import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { CARD } from "../specimens/cards/parts/parts";

/** Placeholder with the layout of the care profile on a phone: intro and a card with its fields and the save button (DS-52, DS-53). */
export function CareProfileSectionSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-14 w-full" />
        <Columns kind="wideCards" as="ul">
          <li aria-hidden="true" className={CARD}>
            <Stack dense>
              <TextPair>
                <Skeleton className="h-7 w-2/3" />
                <Skeleton className="h-5 w-1/2" />
              </TextPair>
              <Stack>
                <Stack dense>
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="border-t border-border py-3">
                      <Stack dense>
                        <Skeleton className="h-5 w-1/2" />
                        <Skeleton className="h-11 w-full" />
                        <Skeleton className="h-11 w-full" />
                      </Stack>
                    </div>
                  ))}
                </Stack>
                <Skeleton className="h-12 w-full" />
              </Stack>
            </Stack>
          </li>
        </Columns>
      </Stack>
    </SkeletonGroup>
  );
}
