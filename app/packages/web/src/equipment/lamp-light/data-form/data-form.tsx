import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { texts } from "@/shared/lib/text-rules/texts";
import { groupNumber } from "@/shared/lib/text-rules/typed-number";
import table from "../../equipment.de.json";
import { wholeNumber } from "../parse";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

const LABEL = "min-w-0 text-sm";

/** The manufacturer's statement about a lamp (DM-EQU-02): power in watt and light intensity in lux; empty = unknown. */
export function DataForm(props: {
  lampName: string;
  powerW: number | null;
  luxStatement: number | null;
  busy: boolean;
  onSend: (data: { powerW: number | null; luxStatement: number | null }) => void;
}) {
  const [power, setPower] = useState(groupNumber(props.powerW?.toString() ?? ""));
  const [statement, setStatement] = useState(groupNumber(props.luxStatement?.toString() ?? ""));
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const powerW = wholeNumber(power);
    const luxStatement = wholeNumber(statement);
    if (Number.isNaN(powerW) || Number.isNaN(luxStatement)) return setProblem(t("data.problem"));
    setProblem(null);
    props.onSend({ powerW, luxStatement });
  };
  return (
    <FormRoot onSubmit={submit} aria-label={t("data.form", { name: props.lampName })}>
      <Stack>
        <Columns kind="pair">
          <label className={LABEL}>
            <Stack dense as="span">
              {t("data.power")}
              <Input
                inputMode="numeric"
                grouped
                value={power}
                suffix="W"
                onChange={(e) => setPower(e.target.value)}
              />
            </Stack>
          </label>
          <label className={LABEL}>
            <Stack dense as="span">
              {t("data.statement")}
              <Input
                inputMode="numeric"
                grouped
                value={statement}
                suffix={t("unit.lux")}
                onChange={(e) => setStatement(e.target.value)}
              />
            </Stack>
          </label>
        </Columns>
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        <Button type="submit" size="touch" variant="secondary" blocked={props.busy}>
          {t("data.save")}
        </Button>
      </Stack>
    </FormRoot>
  );
}
