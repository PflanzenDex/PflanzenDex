import type { Control } from "react-hook-form";
import { WISH_LIMITS, type ZoneStock, zoneLabel } from "@pflanzendex/core";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { Select } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../wishlist.de.json";
import type { WishFields } from "../../schemas";

const ui = texts(table);

const plants = (n: number) => (n === 1 ? ui("form.plants.one") : ui("form.plants.other", { n }));

type FieldProps = { control: Control<WishFields> };

/**
 * The name of a wish without a species of the catalog (F-0171): it shows only after a search without a hit took the typed
 * text over, so a species pick is never doubled by a free name. The required name is not behind "Mehr Angaben" (SG-FORM-04).
 */
export function NameField({ control }: FieldProps) {
  return (
    <FormField
      control={control}
      name="name"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{ui("form.ownName")}</FormLabel>
          <FormControl>
            <Input {...field} autoComplete="off" maxLength={WISH_LIMITS.name.max} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** The German name, optional, behind "Mehr Angaben" (SG-FORM-01). */
export function GermanNameField({ control }: FieldProps) {
  return (
    <FormField
      control={control}
      name="german"
      render={({ field }) => (
        <FormItem>
          <FormLabel optional>{ui("form.german")}</FormLabel>
          <FormControl>
            <Input {...field} autoComplete="off" maxLength={WISH_LIMITS.german.max} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/**
 * The target light zone (F-0171): a menu with the zones and "unbekannt", in the short part of the form under the species,
 * because it decides where the wish stands in the list. It starts with the zone of the last wish, or the emptiest one.
 */
export function ZoneField({ control, zones }: FieldProps & { zones: readonly ZoneStock[] }) {
  return (
    <FormField
      control={control}
      name="targetZoneId"
      render={({ field }) => (
        <FormItem>
          <FormLabel optional>{ui("form.zone")}</FormLabel>
          <FormControl>
            <Select {...field}>
              <option value="">{ui("form.unknown")}</option>
              {zones.map((z) => (
                <option key={z.zoneId} value={z.zoneId}>
                  {zoneLabel(z.name)} — {plants(z.count)}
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

export function ChoiceFields({ control }: FieldProps) {
  return (
    <>
      <FormField
        control={control}
        name="difficulty"
        render={({ field }) => (
          <FormItem>
            <FormLabel optional>{ui("form.difficulty")}</FormLabel>
            <FormControl>
              <Select {...field}>
                <option value="">{ui("form.unknown")}</option>
                <option value="1">{ui("card.level.easy")}</option>
                <option value="2">{ui("card.level.medium")}</option>
                <option value="3">{ui("card.level.hard")}</option>
              </Select>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="reasoning"
        render={({ field }) => (
          <FormItem>
            <FormLabel optional>{ui("wish.reasoning")}</FormLabel>
            <FormControl>
              <Textarea {...field} rows={3} maxLength={WISH_LIMITS.reasoning.max} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}

/**
 * The picture address and its source (SG-FORM-01): both are optional, and each says "(optional)". The rule that they belong
 * together stands in the error text only. One line says that the address is not opened by the app itself (P-05).
 */
export function ImageFields({ control }: FieldProps) {
  return (
    <>
      <FormField
        control={control}
        name="imageUrl"
        render={({ field }) => (
          <FormItem>
            <FormLabel optional>{ui("form.imageUrl")}</FormLabel>
            <FormControl>
              <Input
                {...field}
                type="url"
                inputMode="url"
                autoComplete="off"
                maxLength={WISH_LIMITS.imageUrl.max}
              />
            </FormControl>
            <FormDescription>{ui("form.imageHint")}</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="imageSource"
        render={({ field }) => (
          <FormItem>
            <FormLabel optional>{ui("form.imageSource")}</FormLabel>
            <FormControl>
              <Input {...field} autoComplete="off" maxLength={WISH_LIMITS.imageSource.max} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
