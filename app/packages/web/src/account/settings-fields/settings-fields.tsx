import type { Control } from "react-hook-form";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/ui/form";
import { MoreHelp } from "@/shared/ui/more-help";
import { FieldLegend, FieldSet } from "@/shared/ui/field.set";
import { Input } from "@/shared/ui/input";
import { Stepper } from "@/shared/ui/stepper";
import {
  POSITION_THRESHOLD_DEFAULTS as DEFAULTS,
  REPLENISH_BUFFER_LIMITS as BUFFER,
} from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { OCCASIONS, type Occasion } from "../api/account-api";
import { formatLux, parseLux, type ProfileFields as Fields } from "../schemas";
import table from "./settings-fields.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";

const ui = texts(table);

export const OCCASION_TEXT: Record<Occasion, string> = {
  phase: ui("occasion.phase"),
  treatment: ui("occasion.treatment"),
  measurement: ui("occasion.measurement"),
  watering: ui("occasion.watering"),
  swap: ui("occasion.swap"),
  friends: ui("occasion.friends"),
  equipment: ui("occasion.equipment"),
};

const zones = (): string[] => {
  const all = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
  return all ? all("timeZone") : [];
};

type FieldProps = { control: Control<Fields> };

/**
 * The buffer of the wishlist warning (US-WUN-02), an account setting next to the time zone. A whole number from 0 to 10 is a
 * stepper (US-QS-32, SG-CTRL-04): no keyboard opens and no wrong number can be typed. The form keeps the number as text, as
 * the other fields do; the group still saves it with "Sichern".
 */
export function BufferField({ control }: FieldProps) {
  return (
    <FormField
      control={control}
      name="replenishBuffer"
      render={({ field }) => (
        <FormItem>
          <FormControl>
            <Stepper
              label={ui("bufferLabel")}
              min={BUFFER.min}
              max={BUFFER.max}
              value={Number(field.value)}
              onChange={(n) => field.onChange(String(n))}
            />
          </FormControl>
          <MoreHelp more={ui("bufferMore")}>{ui("bufferHelp")}</MoreHelp>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** The labels of the four thresholds, from the highest to the lowest (US-LIC-03, FR-LIC-05). */
const POSITION_LABELS = [
  ui("thresholds.direct"),
  ui("thresholds.veryNear"),
  ui("thresholds.near"),
  ui("thresholds.middle"),
] as const;

/** The four thresholds of the position recommendation: one labelled field each, German grouping, the unit Lux. */
export function ThresholdsField({ control }: FieldProps) {
  return (
    <FieldSet>
      <FieldLegend variant="label" className="mb-0">
        {ui("thresholds.legend")}
      </FieldLegend>
      <MoreHelp more={ui("thresholds.default", { values: DEFAULTS.map(formatLux).join(", ") })}>
        {ui("thresholds.help")}
      </MoreHelp>
      {POSITION_LABELS.map((label, i) => (
        <FormField
          key={label}
          control={control}
          name={`positionThresholds.${i}`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>{label}</FormLabel>
              <ControlRow nowrap>
                <FormControl>
                  <Input
                    {...field}
                    inputMode="numeric"
                    autoComplete="off"
                    className="tabular-nums"
                    onBlur={() => {
                      const n = parseLux(field.value);
                      if (n !== null) field.onChange(formatLux(n));
                      field.onBlur();
                    }}
                  />
                </FormControl>
                <span className="whitespace-nowrap">{ui("thresholds.unit")}</span>
              </ControlRow>
              <FormMessage />
            </FormItem>
          )}
        />
      ))}
    </FieldSet>
  );
}

export function NameFields({ control, fromDevice }: FieldProps & { fromDevice: boolean }) {
  return (
    <>
      <FormField
        control={control}
        name="displayName"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{ui("name.label")}</FormLabel>
            <FormControl>
              <Input {...field} autoComplete="nickname" maxLength={80} />
            </FormControl>
            <MoreHelp more={ui("name.more")}>{ui("name.help")}</MoreHelp>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="timeZone"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{ui("zone.label")}</FormLabel>
            <FormControl>
              <Input {...field} list="time-zones" autoComplete="off" />
            </FormControl>
            <datalist id="time-zones">
              {zones().map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
            <FormDescription>
              {fromDevice ? ui("zone.fromDevice") : ui("zone.hint")}
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}

/** The occasions about swapping and friends have no meaning while "social" is off (US-DEV-06); the stored values stay. */
const SOCIAL_OCCASIONS: readonly Occasion[] = ["swap", "friends"];

/** The occasions that have a switch: swapping and friends only while the function group "social" is on. */
export const visibleOccasions = (social: boolean): Occasion[] =>
  OCCASIONS.filter((o) => social || !SOCIAL_OCCASIONS.includes(o));
