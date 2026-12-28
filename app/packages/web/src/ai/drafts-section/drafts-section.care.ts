// The titles of the drafted care writes (US-KI-14): a treatment planned or ticked off, a care phase move and the photo of a
// measurement. Each names every value adopting it writes (US-KI-09, KI-R3); the words of the client stand in quotes.
import {
  COMPLETE_WRITE,
  COURSE_DEFAULTS,
  MOVE_WRITE,
  PHOTO_WRITE,
  PLAN_WRITE,
} from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";
import { quoted } from "./drafts-section.client-text";

const ui = texts(table);

interface CareContent {
  readonly reason?: unknown;
  readonly agent?: unknown;
  readonly date?: unknown;
  readonly count?: unknown;
  readonly intervalDays?: unknown;
}
type Values = readonly (string | false)[];
type Day = Parameters<typeof ui>[0];

const dayIn = (key: Day, value: unknown) =>
  typeof value === "string" && value !== "" && ui(key, { date: dateText(value) });
const agentText = (agent: unknown) =>
  typeof agent === "string" &&
  agent.trim() !== "" &&
  ui("drafts.care.agent", { agent: quoted(agent) });

/** One of the two numbers makes it a course; the other one is then the app's default (US-BEH-02). */
const courseText = ({ count, intervalDays }: CareContent) =>
  (count ?? intervalDays ?? null) !== null &&
  ui("drafts.care.course", {
    count: String(count ?? COURSE_DEFAULTS.count),
    days: String(intervalDays ?? COURSE_DEFAULTS.intervalDays),
  });

const planned = (c: CareContent): Values => [
  typeof c.reason === "string" && quoted(c.reason),
  agentText(c.agent),
  dayIn("drafts.care.from", c.date),
  courseText(c),
];

/** A treatment that is done already keeps its day, whatever day the draft holds (US-BEH-03, KI-R3). */
const doneText = (c: CareContent, { status, treatment }: AiDraftRow) =>
  treatment?.doneAt
    ? dayIn(status === "open" ? "drafts.care.alreadyDone" : "drafts.care.done", treatment.doneAt)
    : dayIn("drafts.care.done", c.date);

/** The treatment comes from the account, not from the draft; `null` = not there any more (P-04, P-08). */
const tickedOff = (c: CareContent, d: AiDraftRow): Values => [
  ...(d.treatment
    ? [
        quoted(d.treatment.reason),
        agentText(d.treatment.agent),
        dayIn("drafts.care.due", d.treatment.dueAt),
      ]
    : [ui("drafts.care.treatmentUnknown")]),
  doneText(c, d),
];

const onDay = (c: CareContent): Values => [
  typeof c.date === "string" && c.date !== "" && dateText(c.date),
];

const VALUES: Readonly<Record<string, (c: CareContent, d: AiDraftRow) => Values>> = {
  [PLAN_WRITE]: planned,
  [COMPLETE_WRITE]: tickedOff,
  [MOVE_WRITE]: onDay,
  [PHOTO_WRITE]: onDay,
};

/** The plants the draft is about, followed by every value it sets; `undefined` for a draft of another area. */
export function careText(plants: string, d: AiDraftRow): string | undefined {
  const values = VALUES[d.type]?.((d.content ?? {}) as CareContent, d);
  return values && [plants, ...values.filter((v) => v !== false)].join(", ");
}
