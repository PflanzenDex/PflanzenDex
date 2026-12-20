import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";
import { wholeNumber } from "../parse";

const t = texts(table);

const LABEL = "flex min-w-0 flex-col gap-1 text-sm";

/** The manufacturer's statement about a lamp (DM-EQU-02): power in watt and light intensity in lux; empty = unknown. */
export function DataForm(props: {
  lampName: string;
  powerW: number | null;
  luxStatement: number | null;
  busy: boolean;
  onSend: (data: { powerW: number | null; luxStatement: number | null }) => void;
}) {
  const [power, setPower] = useState(props.powerW?.toString() ?? "");
  const [statement, setStatement] = useState(props.luxStatement?.toString() ?? "");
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
    <FormRoot
      onSubmit={submit}
      aria-label={t("data.form", { name: props.lampName })}
      className="flex flex-col gap-2"
    >
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>
          {t("data.power")}
          <Input
            inputMode="numeric"
            value={power}
            suffix="W"
            onChange={(e) => setPower(e.target.value)}
          />
        </label>
        <label className={LABEL}>
          {t("data.statement")}
          <Input
            inputMode="numeric"
            value={statement}
            suffix={t("unit.lux")}
            onChange={(e) => setStatement(e.target.value)}
          />
        </label>
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <Button type="submit" size="touch" variant="secondary" disabled={props.busy}>
        {t("data.save")}
      </Button>
    </FormRoot>
  );
}
