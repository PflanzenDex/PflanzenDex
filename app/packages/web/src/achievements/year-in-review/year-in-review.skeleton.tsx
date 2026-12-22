import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { FACTS } from "./year-facts";
import table from "./year-in-review.de.json";

const t = texts(table);

/** A bar in the height of one text line: the line keeps its height, the bar is a little thinner. */
function Line(props: { className: string }) {
  return (
    <div className="flex h-[1lh] items-center">
      <Skeleton className={cn("h-4", props.className)} />
    </div>
  );
}

/**
 * The loading picture of the year in review (US-QS-14, DS-52, DS-57, issue 1734): the shape of the loaded year, so the
 * sheet does not grow when the year arrives. It has the heading line, the two year buttons, the six fact rows and the
 * lines of the growth. The rows carry the fixed texts of the loaded rows, so they wrap as the loaded ones do; only the
 * counts are blocks, because no number is shown while it loads (P-08). One status with the loading text (DS-56).
 */
export function YearSkeleton() {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={t("loading")} className="min-w-0">
        <Stack>
          <Line className="w-48" />
          <div aria-hidden="true">
            <ControlRow>
              <Skeleton className="h-11 w-24 rounded-pill" />
              <Skeleton className="h-11 w-28 rounded-pill" />
            </ControlRow>
          </div>
          <div aria-hidden="true">
            <TextPair as="ul">
              {FACTS.map(([key, label, basis]) => (
                <li key={key}>
                  <Skeleton className="inline-block h-4 w-5 align-middle" /> {t(label)}{" "}
                  <span className="text-sm text-muted-foreground">({t(basis)})</span>
                </li>
              ))}
            </TextPair>
          </div>
          <div>
            <Line className="w-full" />
            <Line className="w-full" />
            <Line className="w-2/3" />
          </div>
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
