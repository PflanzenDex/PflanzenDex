import { TASK_WISH_CANDIDATES } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Input } from "@/shared/ui/input";
import { Select } from "@/shared/ui/select";
import { texts } from "@/shared/lib/text-rules/texts";
import type { AiTaskType } from "../../../api/connections-api";
import table from "../../../ai.de.json";

const ui = texts(table);

const TYPES: Record<AiTaskType, { title: string; field: string }> = {
  species_profile: {
    title: ui("newTask.type.speciesProfile"),
    field: ui("newTask.field.speciesProfile"),
  },
  wish_candidates: {
    title: ui("newTask.type.wishCandidates"),
    field: ui("newTask.field.wishCandidates"),
  },
  photo_assessment: {
    title: ui("newTask.type.photoAssessment"),
    field: ui("newTask.field.photoAssessment"),
  },
};

/** The two fields of a new task: its type and what it is about (US-KI-08). */
export function TaskFields(props: {
  type: AiTaskType;
  reference: string;
  onType: (type: AiTaskType) => void;
  onReference: (reference: string) => void;
}) {
  return (
    <>
      <label>
        <Stack dense as="span">
          {ui("newTask.type")}
          <Select value={props.type} onChange={(e) => props.onType(e.target.value as AiTaskType)}>
            {Object.entries(TYPES).map(([value, t]) => (
              <option key={value} value={value}>
                {t.title}
              </option>
            ))}
          </Select>
        </Stack>
      </label>
      <label>
        <Stack dense as="span">
          {TYPES[props.type].field}
          {props.type === TASK_WISH_CANDIDATES ? (
            <Select
              value={props.reference || "2"}
              onChange={(e) => props.onReference(e.target.value)}
            >
              {["2", "3", "4"].map((z) => (
                <option key={z} value={z}>
                  {ui("newTask.zone", { zone: z })}
                </option>
              ))}
            </Select>
          ) : (
            <Input value={props.reference} onChange={(e) => props.onReference(e.target.value)} />
          )}
        </Stack>
      </label>
    </>
  );
}
