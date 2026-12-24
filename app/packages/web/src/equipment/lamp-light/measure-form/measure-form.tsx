import { useState } from "react";
import { localToday } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { DateField } from "@/shared/ui/input.date-field";
import { isHandedDate } from "@/shared/ui/input.date-schema";
import { texts } from "@/shared/lib/text-rules/texts";
import { currentTimeZone } from "../../../shared/data";
import type { MeasurementInput } from "../../equipment-api";
import table from "../../equipment.de.json";
import { wholeNumber } from "../parse";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

const LABEL = "min-w-0 text-sm";

/** Checks the fields and builds the input, or names what to fix. */
function toInput(
  date: string,
  luxText: string,
  distance: string,
  method: string,
): { input: MeasurementInput } | { problem: string } {
  const value = wholeNumber(luxText);
  const cm = wholeNumber(distance);
  if (value === null || Number.isNaN(value) || value < 1)
    return { problem: t("measure.problemLux") };
  if (cm !== null && (Number.isNaN(cm) || cm < 1)) return { problem: t("measure.problemDistance") };
  const trimmed = method.trim();
  return {
    input: {
      measuredOn: date,
      lux: value,
      ...(cm !== null ? { distanceCm: cm } : {}),
      ...(trimmed ? { method: trimmed } : {}),
    },
  };
}

/** The four fields of a measurement; the units stand inside the fields as suffixes (SG-FORM-01). */
function MeasureFields(props: {
  date: string;
  onDate: (value: string) => void;
  lux: string;
  onLux: (value: string) => void;
  distance: string;
  onDistance: (value: string) => void;
  method: string;
  onMethod: (value: string) => void;
}) {
  return (
    <Columns kind="pair">
      <label className={LABEL}>
        <Stack dense as="span">
          {t("measure.date")}
          <DateField value={props.date} onChange={(e) => props.onDate(e.target.value)} required />
        </Stack>
      </label>
      <label className={LABEL}>
        <Stack dense as="span">
          {t("measure.lux")}
          <Input
            inputMode="numeric"
            grouped
            value={props.lux}
            suffix={t("unit.lux")}
            onChange={(e) => props.onLux(e.target.value)}
          />
        </Stack>
      </label>
      <label className={LABEL}>
        <Stack dense as="span">
          {t("measure.distance")}
          <Input
            inputMode="numeric"
            grouped
            value={props.distance}
            suffix="cm"
            onChange={(e) => props.onDistance(e.target.value)}
          />
        </Stack>
      </label>
      <label className={LABEL}>
        <Stack dense as="span">
          {t("measure.method")}
          <Input
            value={props.method}
            maxLength={60}
            onChange={(e) => props.onMethod(e.target.value)}
          />
        </Stack>
      </label>
    </Columns>
  );
}

/**
 * Adds one measurement of a lamp (US-EQU-03): date (today, in the keeper's time zone, NFR-08) and lux are required,
 * distance and method may stay empty (unknown, P-08). The server validates again (P-03).
 */
type MeasureFormProps = {
  lampName: string;
  busy: boolean;
  onSend: (input: MeasurementInput) => Promise<boolean>;
};

export function MeasureForm(props: MeasureFormProps) {
  const [date, setDate] = useState(() => localToday(new Date(), currentTimeZone()));
  const [luxText, setLuxText] = useState("");
  const [distance, setDistance] = useState("");
  const [method, setMethod] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isHandedDate(date)) return; // no real day: its field says so on leaving it (US-QS-32)
    const checked = toInput(date, luxText, distance, method);
    if ("problem" in checked) return setProblem(checked.problem);
    setProblem(null);
    if (await props.onSend(checked.input)) {
      setLuxText("");
      setDistance("");
      setMethod("");
    }
  };
  return (
    <FormRoot onSubmit={submit} aria-label={t("measure.form", { name: props.lampName })}>
      <Stack>
        <MeasureFields
          date={date}
          onDate={setDate}
          lux={luxText}
          onLux={setLuxText}
          distance={distance}
          onDistance={setDistance}
          method={method}
          onMethod={setMethod}
        />
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        <Button type="submit" variant="tinted" size="touch" blocked={props.busy}>
          {t("measure.save")}
        </Button>
      </Stack>
    </FormRoot>
  );
}
