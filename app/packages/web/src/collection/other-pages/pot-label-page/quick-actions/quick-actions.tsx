// The quick actions of a pot label (US-BES-17, P-09): the plant's name, the actions with their state, what a write said and
// the way to the plant.
import { Link } from "react-router";
import type { Specimen } from "@pflanzendex/core";
import { useInvalidate, useWriteAction } from "@/shared/data";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import table from "../pot-label-page.de.json";
import { ActionPairs } from "./action-pairs/action-pairs";

type Token = () => Promise<string | undefined>;
const ui = texts(table);

/**
 * The active plant with its quick actions; an archived plant opens `Archived` instead (see `LabelPlant`). A write refreshes all
 * monitoring data, so the state lines show the new state (US-MON-05, US-MON-09).
 */
export function QuickActions(props: {
  api: string;
  token: Token;
  specimen: Specimen;
  back: PageBack;
  onMeasure: () => void;
}) {
  const { api, token, specimen, back, onMeasure } = props;
  const write = useWriteAction(token, useInvalidate(["monitoring"]));
  return (
    <section aria-labelledby="pot-label-title" className="min-w-0">
      <Stack>
        <PageHeader headingId="pot-label-title" title={specimen.name} back={back} />
        <ActionPairs
          api={api}
          token={token}
          specimen={specimen}
          write={write}
          onMeasure={onMeasure}
        />
        {write.message ? (
          <p role="status" className="text-sm">
            {write.message}
          </p>
        ) : null}
        {write.error ? (
          <Banner
            variant="error"
            {...(write.error.dismiss ? { onDismiss: write.error.dismiss } : {})}
          >
            {errorText(write.error.code)}
          </Banner>
        ) : null}
        <Button asChild variant="link">
          <Link to={plantAddress(specimen.id)}>{ui("toPlant")}</Link>
        </Button>
      </Stack>
    </section>
  );
}
