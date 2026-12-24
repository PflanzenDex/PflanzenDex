import { useCallback } from "react";
import { MARKER_WRITE } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { entityKey, useInvalidate, useWriteAction } from "../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { adoptDraft, discardDraft, loadDrafts, type AiDraftRow } from "../api/connections-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { DraftsSkeleton } from "./drafts-section.skeleton";
import { EmptySheet, NEW_TASK_LAYER } from "../clients-section/connect-step/connect-step";
import { WriteNotes } from "../write-notes/write-notes";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
const KEY = ["ai", "drafts"] as const;

const TYPE_TEXT: Record<string, string> = {
  wish: ui("drafts.type.wish"),
  species: ui("drafts.type.species"),
  photo_assessment: ui("drafts.type.photoAssessment"),
  discover_decision: ui("drafts.type.discoverDecision"),
  // The writes of a client that may only create drafts (US-KI-14): one label per write tool.
  create_specimen: ui("drafts.type.createSpecimen"),
  set_specimen_marker: ui("drafts.type.setSpecimenMarker"),
  correct_catch_date: ui("drafts.type.correctCatchDate"),
  set_specimen_location: ui("drafts.type.setSpecimenLocation"),
  set_specimen_light_zone: ui("drafts.type.setSpecimenLightZone"),
  repot_specimen: ui("drafts.type.repotSpecimen"),
  restore_specimen: ui("drafts.type.restoreSpecimen"),
  record_measurement: ui("drafts.type.recordMeasurement"),
  record_watering: ui("drafts.type.recordWatering"),
};
const DECISION_TEXT: Record<string, string> = {
  yes: ui("drafts.decision.yes"),
  no: ui("drafts.decision.no"),
};
const QUALITY_TEXT: Record<string, string> = {
  healthy: ui("drafts.quality.healthy"),
  etiolated: ui("drafts.quality.etiolated"),
};
const STATUS_TEXT: Record<AiDraftRow["status"], string> = {
  open: ui("drafts.status.open"),
  adopted: ui("drafts.status.adopted"),
  discarded: ui("drafts.status.discarded"),
  expired: ui("drafts.status.expired"),
};

/** A marker draft names the plant and the new marker, or says that the marker is removed (US-KI-09, issue 3208). */
const markerTitle = (d: AiDraftRow) => {
  const { marker } = (d.content ?? {}) as { marker?: unknown };
  const next = typeof marker === "string" ? marker.trim() : "";
  const plant = d.plantName ?? ui("drafts.marker.unknownPlant");
  return next
    ? `${TYPE_TEXT[d.type]}: ${ui("drafts.marker.set", { marker: next, plant })}`
    : ui("drafts.marker.removed", { plant });
};

const title = (d: AiDraftRow) => {
  if (d.type === MARKER_WRITE) return markerTitle(d);
  const content = d.content as {
    name?: unknown;
    latinName?: unknown;
    quality?: unknown;
    species?: unknown;
    decision?: unknown;
  } | null;
  const decided = content?.species
    ? `${String(content.species)} (${DECISION_TEXT[String(content.decision)] ?? ""})`
    : undefined;
  const label =
    content?.name ?? content?.latinName ?? decided ?? QUALITY_TEXT[String(content?.quality)];
  const name = typeof label === "string" ? label : "";
  return `${TYPE_TEXT[d.type] ?? d.type}${name ? `: ${name}` : ""}`;
};

function Draft(props: {
  api: string;
  row: AiDraftRow;
  busy: boolean;
  run: ReturnType<typeof useWriteAction>["run"];
}) {
  const { api, row, busy, run } = props;
  return (
    <div className="rounded-lg border border-border p-3">
      <Stack dense>
        <MetaLine justify="split" align="baseline">
          <strong className="break-all">{title(row)}</strong>
          <span>{STATUS_TEXT[row.status]}</span>
        </MetaLine>
        <p className="m-0 text-sm text-muted-foreground">
          {ui("drafts.from", { name: row.clientName })}{" "}
          <span className="break-all">{row.source}</span>
        </p>
        {row.status === "open" && (
          <ControlRow>
            <Button
              size="sm"
              disabled={busy}
              aria-label={ui("drafts.adoptLabel", { title: title(row) })}
              onClick={() =>
                void run(
                  (t, opts) => adoptDraft(api, t, row.id, opts),
                  ui("drafts.adopted"),
                  entityKey("draft", row.id, "adopt"),
                )
              }
            >
              {ui("drafts.adopt")}
            </Button>
            <Button
              variant="plain"
              size="sm"
              disabled={busy}
              aria-label={ui("drafts.discardLabel", { title: title(row) })}
              onClick={() =>
                void run(
                  (t, opts) => discardDraft(api, t, row.id, opts),
                  ui("drafts.discarded"),
                  entityKey("draft", row.id, "discard"),
                )
              }
            >
              {ui("drafts.discard")}
            </Button>
          </ControlRow>
        )}
      </Stack>
    </div>
  );
}

function List(props: { api: string; token: Token; rows: readonly AiDraftRow[] }) {
  const again = useInvalidate(KEY);
  const write = useWriteAction(props.token, again);
  return (
    <Stack>
      <p className="m-0 text-sm text-muted-foreground">{ui("drafts.intro")}</p>
      {props.rows.length === 0 ? (
        <EmptySheet
          title={ui("drafts.emptyTitle")}
          description={ui("drafts.empty")}
          layer={NEW_TASK_LAYER}
          label={ui("step.newTask")}
        />
      ) : (
        <ScrollEntries
          items={props.rows}
          pageSize={2}
          label={ui("drafts.label")}
          getKey={(row) => row.id}
          renderItem={(row) => (
            <Draft api={props.api} row={row} busy={write.running} run={write.run} />
          )}
        />
      )}
      <WriteNotes error={write.error} status={write.message} />
    </Stack>
  );
}

/** The inbox "Entwürfe" of the AI client's results (US-KI-09): adopt or discard each one (KI-R3). */
export function DraftsSection(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadDrafts(props.api, t), [props.api]);
  return (
    <LoadFrame
      queryKey={KEY}
      token={props.token}
      load={load}
      loadingText={ui("drafts.loading")}
      loadingFallback={<DraftsSkeleton label={ui("drafts.loading")} />}
    >
      {(rows) => <List api={props.api} token={props.token} rows={rows} />}
    </LoadFrame>
  );
}
