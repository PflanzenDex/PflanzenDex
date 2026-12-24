import { useCallback, useMemo } from "react";
import { useInvalidate } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { loadMeasurementView } from "../../shared/api/measurements-api";
import { PlantGrowthPageSkeleton } from "./plant-growth-page.skeleton";
import { PlantGrowthView } from "./plant-growth-page.view";
import { useReadingRemoval } from "./reading-edit/use-reading-removal";
import { useReadingSheet } from "./reading-edit/use-reading-sheet";
import { useReadingWrites } from "./reading-edit/use-reading-writes";
import table from "./plant-growth-page.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * The page "Verlauf" of one plant (US-QS-32, F-0204, Q-130): the growth line ("Wachstum: …", unknown before 90 days between two
 * readings, Q-34), the curve with its axes and the readings, newest first. It is the one history view of the plant: "Überblick"
 * and "Verlauf" open it, the page holds no second "Verlauf". Without a reading it says so and offers the first one (P-09).
 *
 * A reading is a button, in the list and as a point of the curve: it opens the one sheet with "Bearbeiten" and "Löschen" (US-WAC-08).
 * A deleted reading stays in its place for the undo window as "Gelöscht · Rückgängig" (SG-FEED-03), so a deleted last reading
 * does not show the empty page while its undo is there. Curve, growth line and list follow from the reload after each write.
 */
export function PlantGrowthPage(props: {
  api: string;
  token: Token;
  specimenId: string;
  /** Opens the measuring, from the empty page. */
  onMeasure?: () => void;
}) {
  const { api, token, specimenId } = props;
  const key = useMemo(() => ["care", "measurements", specimenId], [specimenId]);
  const load = useCallback(
    (accessToken: string) => loadMeasurementView(api, accessToken, specimenId),
    [api, specimenId],
  );
  const access = useMemo<PhotoAccess>(() => ({ api, token }), [api, token]);
  const writes = useReadingWrites(api, token, specimenId, useInvalidate(key));
  const removal = useReadingRemoval(writes);
  const sheet = useReadingSheet();
  const held = new Set(removal.undo.held.map((h) => h.key));
  const loading = t("loading");
  return (
    <LoadFrame
      queryKey={key}
      token={token}
      load={load}
      loadingText={loading}
      loadingFallback={<PlantGrowthPageSkeleton label={loading} />}
      empty={{
        isEmpty: (view) => view.measurements.length === 0 && held.size === 0,
        title: t("empty.line"),
        section: true,
        ...(props.onMeasure
          ? { action: { label: t("empty.action"), onClick: props.onMeasure } }
          : {}),
      }}
    >
      {(view) => (
        <PlantGrowthView
          view={view}
          access={access}
          specimenId={specimenId}
          writes={writes}
          removal={removal}
          sheet={sheet}
        />
      )}
    </LoadFrame>
  );
}
