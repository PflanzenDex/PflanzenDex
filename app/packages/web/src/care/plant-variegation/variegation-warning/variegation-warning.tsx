import type { ReactNode } from "react";
import type { VariegationView, VariegationWarning } from "@pflanzendex/core";
import { useFeature } from "@/shared/data";
import { errorText, refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { SourceLinks } from "@/shared/patterns/elements/source-links/source-links";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { useRequest, type Request } from "@/shared/request/use-request";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { loadVariegation } from "../variegation-api";
import table from "./variegation-warning.de.json";

const t = texts(table);

type Props = {
  api: string;
  token: () => Promise<string | undefined>;
  specimenId: string;
  /** The part of the page that the warning stands above. */
  children: ReactNode;
};

/** Each risk with what was seen and its next step, then the sources of all of them (P-08, P-09). */
function Warning({ warning }: { warning: VariegationWarning }) {
  return (
    <Banner variant="warning" title={t("title")}>
      <Stack>
        {warning.risks.map((r) => (
          <Stack dense key={r.kind}>
            <p>{`${r.finding} ${r.risk}`}</p>
            <p>{r.step}</p>
          </Stack>
        ))}
        <SourceLinks sources={warning.risks.flatMap((r) => r.sources)} />
      </Stack>
    </Banner>
  );
}

/** What stands above the content: the warning, or that it could not be read; nothing without a warning. */
function notice(read: Request<VariegationView>): ReactNode {
  const warning = read.value?.warning;
  if (warning) return <Warning warning={warning} />;
  if (read.status !== "error" || read.value) return null;
  return (
    <Banner variant="error" title={t("failed")} action={{ label: t("retry"), onClick: read.retry }}>
      {read.error ? refusalText(read.error) : errorText(undefined)}
    </Banner>
  );
}

function Loading() {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={t("loading")} className="min-w-0">
        <Stack>
          <Skeleton className="h-24 w-full rounded-card" />
          <Skeleton className="h-24 w-full rounded-card" />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}

function Read({ api, token, specimenId, children }: Props) {
  const read = useRequest({
    queryKey: ["care", "variegation", specimenId],
    token,
    load: (tk) => loadVariegation(api, tk, specimenId),
  });
  if (read.status === "pending") return <Loading />;
  return (
    <Stack>
      {notice(read)}
      {children}
    </Stack>
  );
}

/**
 * The warnings of a variegated plant above a part of its page (US-VAR-08): computed on the server from its events, read with
 * the history of the plant. The part waits for this read, so no warning appears later above what is already being read
 * (DS-54). A read that fails says so and keeps the part (P-10). With the function "variegation" off nothing is read (P-12).
 */
export function VariegationWarningGate(props: Props) {
  if (!useFeature("variegation")) return <>{props.children}</>;
  return <Read {...props} />;
}
