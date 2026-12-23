import type { ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./today-filter.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * "Heute" narrowed to one kind of task (`?tasks=watering`, US-QS-26): the page title, a notice that the filter is on and
 * which tasks stay hidden (P-10), the one control that clears it (P-09), and the filtered list as `children`. The notice
 * stays above the list, so the filter is the first thing read after the title.
 */
export function TodayFilter(props: { onClear: () => void; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <Stack dense>
        <PageHeader large headingId="today-title" title={t("page.title")} />
        <div className="rounded-lg border border-border p-3">
          <ControlRow justify="split">
            <p className="min-w-0 text-sm">
              <span className="font-semibold">{t("filter.shown")}</span> {t("filter.hidden")}
            </p>
            <Button variant="tinted" size="sm" onClick={props.onClear}>
              {t("filter.clear")}
            </Button>
          </ControlRow>
        </div>
        <section aria-labelledby="filter-title">
          <Stack dense>
            <h2 id="filter-title" className="sr-only">
              {t("filter.title")}
            </h2>
            {props.children}
          </Stack>
        </section>
      </Stack>
    </div>
  );
}
