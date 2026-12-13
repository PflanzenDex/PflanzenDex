import type { DoneListRow } from "@pflanzendex/core";
import { useCallback, useState } from "react";
import { Label } from "@/shared/ui/label";
import { Select } from "@/shared/ui/select";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import { DONE_KEY } from "../../shared/api/query-keys";
import { CARD_CLASSES, LIST_CLASSES } from "../../shared/notices/notices";
import { dateText } from "../../shared/text";
import { TreatmentHistorySkeleton } from "./treatment-history.skeleton";
import { loadDoneTreatments } from "../../shared/api/treatments-api";
import table from "./treatment-history.de.json";

const ui = texts(table);
type Token = () => Promise<string | undefined>;
const ALL = "";

function Entry({ row }: { row: DoneListRow }) {
  return (
    <li className={CARD_CLASSES}>
      <h3 className="font-semibold">{row.reason}</h3>
      <p className="text-muted-foreground">{ui("entry.plant", { name: row.specimenName })}</p>
      <p className="text-muted-foreground">{ui("entry.agent", { agent: row.agent ?? "—" })}</p>
      <p className="text-muted-foreground">{ui("entry.due", { date: dateText(row.dueAt) })}</p>
      <p className="text-muted-foreground">
        {ui("entry.done", { date: row.doneAt ? dateText(row.doneAt) : ui("unknown") })}
      </p>
    </li>
  );
}

/** The plants that have a done treatment, by name: the choices of the filter (an archived plant keeps its history, P-10). */
function plantsOf(rows: readonly DoneListRow[]): { id: string; name: string }[] {
  const byId = new Map(rows.map((r) => [r.specimenId, r.specimenName] as const));
  return [...byId]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

function DoneList(props: { rows: readonly DoneListRow[] }) {
  const [plant, setPlant] = useState(ALL);
  const plants = plantsOf(props.rows);
  const shown = plant === ALL ? props.rows : props.rows.filter((r) => r.specimenId === plant);
  if (props.rows.length === 0) return <EmptySection text={ui("none.line")} />;
  return (
    <>
      {/* One plant needs no choice (F-0101); with two or more the keeper narrows the list to one of them. */}
      {plants.length > 1 && (
        <div className="flex max-w-xl flex-col gap-2">
          <Label htmlFor="done-plant">{ui("filter.label")}</Label>
          <Select id="done-plant" value={plant} onChange={(e) => setPlant(e.target.value)}>
            <option value={ALL}>{ui("filter.all")}</option>
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
      )}
      {shown.length === 0 ? (
        <EmptySection
          text={ui("none.plant")}
          action={{ label: ui("all"), onClick: () => setPlant(ALL) }}
        />
      ) : (
        <ul className={LIST_CLASSES} aria-label={ui("title")}>
          {shown.map((row) => (
            <Entry key={row.id} row={row} />
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * The done treatments of every plant, the latest first (US-BEH-03: completed entries remain as history; the segment
 * "Erledigt" of the page "Behandlungen", US-QS-18). The list shows at once, with no plant to choose first; from two plants
 * a filter narrows it to one. Without any, the view says so (P-09). The heading is for screen readers when the page names
 * the part (`host`).
 */
export function TreatmentHistory(props: { api: string; token: Token; host?: boolean }) {
  const { api, token } = props;
  const load = useCallback((t: string) => loadDoneTreatments(api, t), [api]);
  return (
    <section aria-labelledby="treatment-history-title" className="flex flex-col gap-3">
      <h2
        id="treatment-history-title"
        className={props.host ? "sr-only" : "text-base font-semibold"}
      >
        {ui("title")}
      </h2>
      <LoadFrame
        queryKey={DONE_KEY}
        token={token}
        load={load}
        loadingText={ui("loading")}
        loadingFallback={<TreatmentHistorySkeleton label={ui("loading")} />}
      >
        {(rows: readonly DoneListRow[]) => <DoneList rows={rows} />}
      </LoadFrame>
    </section>
  );
}
