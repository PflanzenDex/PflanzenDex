import type { CostPerUser, OperatorCostFigure } from "@pflanzendex/core";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId, useMemo } from "react";
import { type Control } from "react-hook-form";
import { FormBar } from "@/shared/ui/form-bar";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormRoot,
  useFieldForm,
} from "@/shared/ui/form";
import { TextField } from "@/shared/ui/input";
import { MonthField } from "@/shared/ui/input.month-field";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { groupNumber } from "@/shared/lib/text-rules/typed-number";
import { costSchema, parseAmount, type CostFields } from "../../schemas";
import table from "./operator-cost.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/** An amount in cents as money in German notation, e.g. `1.234,50 €`. */
export const moneyText = (cents: number, currency: string): string =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency }).format(cents / 100);

/** `2026-10` as `Oktober 2026`. */
export function monthText(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("de-DE", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year ?? 2000, (m ?? 1) - 1, 1)));
}

/**
 * The cost per active account with its source, or "unbekannt" with the reason (P-08). The month of the figure is named once, with
 * the monthly cost on the same page, so it is not said again here (SG-BASE, each fact once per view).
 */
export function costPerUserText(c: CostPerUser): string {
  if (c.known) return t("perUser.known", { amount: moneyText(c.amountCents, c.currency) });
  return t(c.reason === "no_figure" ? "perUser.noFigure" : "perUser.noAccounts");
}

/** The monthly cost as the operator entered it with its month, or "nicht eingetragen" (P-08). */
export const costText = (cost: OperatorCostFigure | null): string =>
  cost
    ? t("cost.known", {
        amount: moneyText(cost.amountCents, cost.currency),
        month: monthText(cost.month),
      })
    : t("cost.none");

/** The current month as `YYYY-MM` (UTC, like the rule on the server). */
const thisMonth = () => new Date().toISOString().slice(0, 7);

/** The month of a cost entry as a select with German month names (US-QS-24). */
function MonthRow(props: { control: Control<CostFields>; max: string }) {
  return (
    <FormField
      control={props.control}
      name="month"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("month.label")}</FormLabel>
          <FormControl>
            <MonthField {...field} max={props.max} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** The fields as the stored figure fills them; the same object until the figure changes. */
function useStoredFields(cost: OperatorCostFigure | null): CostFields {
  const cents = cost?.amountCents;
  const currency = cost?.currency ?? "EUR";
  const month = cost?.month ?? thisMonth();
  return useMemo(
    () => ({
      amount: cents === undefined ? "" : groupNumber((cents / 100).toFixed(2).replace(".", ",")),
      currency,
      month,
    }),
    [cents, currency, month],
  );
}

/** The operator enters the real hosting cost of one month (US-ACC-05, NFR-16); a new entry replaces the old one. */
export function CostForm(props: {
  cost: OperatorCostFigure | null;
  running: boolean;
  /** Resolves true when the figure was saved; the form is then empty of unsaved input (US-QS-32). */
  onSave: (figure: OperatorCostFigure) => Promise<boolean>;
}) {
  const formId = useId();
  const stored = useStoredFields(props.cost);
  const form = useFieldForm<CostFields>({
    resolver: zodResolver(costSchema),
    defaultValues: stored,
  });
  // The stored figure changed (saved, removed, or put back by the undo): the fields show it without a remount, so the focus
  // stays where it is. A reload that brings the same figure leaves what the operator typed alone.
  const { reset } = form;
  useEffect(() => reset(stored), [reset, stored]);
  // Typed input that is not saved asks before the layer closes (US-QS-32).
  useUnsavedInput(form.formState.isDirty);
  const submit = form.handleSubmit(async (v) => {
    const saved = await props.onSave({
      amountCents: parseAmount(v.amount) ?? 0,
      currency: v.currency.trim().toUpperCase(),
      month: v.month,
    });
    // The layer stays open after a save and shows the notice: the saved values are no unsaved input any more.
    if (saved) form.reset(v);
  });
  return (
    <Form {...form}>
      <FormRoot id={formId} onSubmit={submit}>
        <Stack>
          <TextField
            control={form.control}
            name="amount"
            label={t("amount.label")}
            inputMode="decimal"
            grouped
          />
          <TextField
            control={form.control}
            name="currency"
            label={t("currency.label")}
            maxLength={3}
          />
          <MonthRow control={form.control} max={thisMonth()} />
          {/* The save stands after the last field with "Abbrechen", in the bar of the layer "Monatliche Kosten", never in a sticky footer (US-QS-32, SG-SHEET-04). */}
          <FormBar
            formId={formId}
            confirmName={t("saveName")}
            inactive={props.running}
            busy={props.running}
            needsNetwork
          >
            {t("save")}
          </FormBar>
        </Stack>
      </FormRoot>
    </Form>
  );
}
