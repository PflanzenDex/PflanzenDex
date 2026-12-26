import { FileQuestion } from "lucide-react";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { PATHS, accountAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { useUnlocks } from "../../model/unlocks/unlocks";
import table from "../unlock-page.de.json";
import { UnlockSkeleton } from "../unlock-page.skeleton";

const ui = texts(table);

/** Why the page cannot show the function yet: still loading, failed (with retry, P-10) or unknown (leads on, P-09). */
export function UnavailableCard(props: { status: "pending" | "error" | "unknown" }) {
  const { retry, errorCode } = useUnlocks();
  if (props.status === "pending") return <UnlockSkeleton label={ui("loading")} />;
  if (props.status === "error")
    return (
      <EmptyState
        variant="error"
        title={errorText(errorCode)}
        action={{ label: ui("retry"), onClick: retry }}
      />
    );
  return (
    <EmptyState
      icon={FileQuestion}
      title={ui("unknownHeading")}
      description={ui("unknownText")}
      action={{ label: ui("toToday"), to: PATHS.today }}
      secondary={{ label: ui("allFunctions"), to: accountAddress("functions") }}
    />
  );
}
