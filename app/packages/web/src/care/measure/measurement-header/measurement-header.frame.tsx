import type { MeasurementRow, MeasurementView } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { todayLocal } from "../../../shared/data";
import { HistoryLink } from "../measure-page/history-link/history-link";
import { MeasurementHeader } from "./measurement-header";

// The fact line of the measure sheet in the frame of its content, for the story that judges its boxes in the browser
// (US-QS-32, SG-FEED-05, issue 2940): each case stands twice, with the last measurement of an old date (before a save) and of
// today (after it), so the play can compare the two shapes.

/** An old date: it reads "am 02.01.2026", the widest wording of the fact line (a date within 7 days reads "heute" and the like). */
export const OLD_DATE = "2026-01-02";
/** The values of the cases: a short one, a 3-digit one (the widest one that the line was known to wrap on) and a 4-digit one. */
export const VALUES = [12.5, 112.5, 1234.5] as const;
export const STATUSES = ["plant", "cutting"] as const;
export const STATES = ["before", "after"] as const;

type Status = (typeof STATUSES)[number];
type State = (typeof STATES)[number];

const row = (value: number, date: string): MeasurementRow => ({
  id: "m1",
  specimenId: "s1",
  date,
  value,
  quality: "healthy",
  note: null,
  ratedBy: "keeper",
  photo: null,
});

/** The view of a plant whose last measurement has `value`, taken on an old date before the save and today after it. */
function viewOf(status: Status, value: number, state: State): MeasurementView {
  const last = row(value, state === "before" ? OLD_DATE : todayLocal());
  return {
    specimenId: "s1",
    status,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "",
    measurements: [last],
    last,
    lastRating: null,
    growth: { count: 0, ratePerYear: null, trend: null, signal: null },
  };
}

/**
 * Every case of status, value and state, each in a frame 328 px wide: the content of the sheet on a phone of 360 px (16 px of
 * padding on each side), the narrowest width the app supports (SG-TOUCH-01). The frame names the case in `data-fact-line`.
 */
export function FactLineCases() {
  return (
    <div className="p-4">
      <Stack>
        {STATUSES.flatMap((status) =>
          VALUES.flatMap((value) =>
            STATES.map((state) => (
              <section
                key={`${status}-${value}-${state}`}
                data-fact-line={`${status} ${value} ${state}`}
                className="w-82"
              >
                <MeasurementHeader
                  view={viewOf(status, value, state)}
                  action={<HistoryLink specimenId="s1" />}
                />
              </section>
            )),
          ),
        )}
      </Stack>
    </div>
  );
}
