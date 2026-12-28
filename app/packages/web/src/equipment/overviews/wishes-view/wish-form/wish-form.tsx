import { zodResolver } from "@hookform/resolvers/zod";
import { type Control } from "react-hook-form";
import { EQUIPMENT_LIMITS, EQUIPMENT_TYPES } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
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
import { Input } from "@/shared/ui/input";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useBufferedInput, type SaveTap } from "../../../../shared/data";
import { Select } from "@/shared/ui/select";
import { texts } from "@/shared/lib/text-rules/texts";
import { TYPE_LABELS } from "../../../labels";
import { EMPTY_WISH, toWishInput, wishSchema, type WishFields } from "../../../schemas";
import table from "../../../equipment.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { EquipmentWishInput } from "../wishes-api";

const ui = texts(table);

type TextName = "name" | "productId" | "priceEur";

/** The optional ones say so after the label (SG-FORM-01); a unit stands as the suffix inside the field. */
const TEXTS: {
  name: TextName;
  label: string;
  optional?: boolean;
  suffix?: string;
  max?: number;
  decimal?: boolean;
}[] = [
  { name: "name", label: ui("field.name"), max: EQUIPMENT_LIMITS.name.max },
  {
    name: "productId",
    label: ui("field.productId"),
    optional: true,
    max: EQUIPMENT_LIMITS.productId.max,
  },
  { name: "priceEur", label: ui("field.price"), optional: true, suffix: "€", decimal: true },
];

function TypeField({ control }: { control: Control<WishFields> }) {
  return (
    <FormField
      control={control}
      name="type"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{ui("field.type")}</FormLabel>
          <FormControl>
            <Select {...field}>
              <option value="">{ui("field.choose")}</option>
              {EQUIPMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** The form to record an equipment wish (US-EQU-08): only type and name are required, the rest stays unknown (P-08). */
export function WishForm(props: {
  busy: boolean;
  /** Resolves true when the wish was saved, so the form can be emptied. */
  onCreate: (input: EquipmentWishInput, tap: SaveTap) => Promise<boolean>;
}) {
  const form = useFieldForm<WishFields>({
    resolver: zodResolver(wishSchema),
    defaultValues: EMPTY_WISH,
  });
  // Typed input that is not saved asks before the layer closes (US-QS-32); a save that waits offline is entered.
  const sent = useBufferedInput(JSON.stringify(form.watch()));
  useUnsavedInput(form.formState.isDirty && !sent.buffered);
  const submit = form.handleSubmit(async (values) => {
    const tap = sent.tap();
    if (!(await props.onCreate(toWishInput(values), tap)) || !tap.stays()) return;
    form.reset(EMPTY_WISH);
    sent.onBuffered(false);
  });
  return (
    <Form {...form}>
      <FormRoot onSubmit={submit} aria-label={ui("wishes.create")}>
        <Stack>
          <TypeField control={form.control} />
          {TEXTS.map((t) => (
            <FormField
              key={t.name}
              control={form.control}
              name={t.name}
              render={({ field }) => (
                <FormItem>
                  <FormLabel optional={t.optional}>{t.label}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      autoComplete="off"
                      suffix={t.suffix}
                      {...(t.max ? { maxLength: t.max } : {})}
                      {...(t.decimal ? { inputMode: "decimal" as const, grouped: true } : {})}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
          <Button
            type="submit"
            size="touch"
            blocked={props.busy}
            pending={form.formState.isSubmitting}
          >
            {ui("wishes.save")}
          </Button>
        </Stack>
      </FormRoot>
    </Form>
  );
}
