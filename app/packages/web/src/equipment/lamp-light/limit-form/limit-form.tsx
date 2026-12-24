import { useId, useState } from "react";
import { Button } from "@/shared/ui/button";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";
import { wholeNumber } from "../parse";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * The keeper's limit for "Zone prüfen" (US-EQU-03): the share in percent by which the last measurement may deviate from
 * the ceiling of the zone. There is no default: without a value the app checks nothing and says so (P-08).
 */
export function LimitForm(props: {
  limit: number | null;
  busy: boolean;
  onSend: (percent: number | null) => void;
}) {
  const [text, setText] = useState(props.limit?.toString() ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const hintId = useId();
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const percent = wholeNumber(text);
    if (percent !== null && (Number.isNaN(percent) || percent < 1 || percent > 100))
      return setProblem(t("limit.problem"));
    setProblem(null);
    props.onSend(percent);
  };
  return (
    <FormRoot onSubmit={submit} aria-label={t("check.limit")}>
      <Stack>
        <p className="text-sm text-muted-foreground">
          {props.limit === null ? t("limit.notSet") : t("limit.set", { limit: props.limit })}
        </p>
        <label className="min-w-0 text-sm">
          <Stack dense as="span">
            {t("limit.label")}
            <Input
              inputMode="numeric"
              value={text}
              suffix="%"
              aria-describedby={hintId}
              onChange={(e) => setText(e.target.value)}
            />
          </Stack>
        </label>
        <p id={hintId} className="text-sm text-muted-foreground">
          {t("limit.emptyHint")}
        </p>
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        <Button type="submit" size="touch" variant="secondary" disabled={props.busy}>
          {t("limit.save")}
        </Button>
      </Stack>
    </FormRoot>
  );
}
