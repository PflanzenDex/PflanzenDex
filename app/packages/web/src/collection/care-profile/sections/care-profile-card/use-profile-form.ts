import { useEffect, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useFieldForm } from "@/shared/ui/form";
import { careProfileSchema, type CareProfileFields } from "../../../specimens/model/schemas";

/**
 * The form of the card. It starts with the stored profile and follows it field by field (after "Sichern", after "Auf
 * Katalog zurücksetzen" or after a change on another device): a field whose stored value changed shows it, every other
 * field keeps what the keeper typed and has not saved yet (US-BES-09, SG-FORM-06).
 */
export function useProfileForm(stored: CareProfileFields) {
  const form = useFieldForm<CareProfileFields>({
    resolver: zodResolver(careProfileSchema),
    defaultValues: stored,
  });
  const seen = useRef(stored);
  useEffect(() => {
    const before = seen.current;
    seen.current = stored;
    const fields = Object.keys(stored) as (keyof CareProfileFields)[];
    if (fields.every((f) => before[f] === stored[f])) return;
    const typed = form.getValues();
    form.reset(
      Object.fromEntries(
        fields.map((f) => [f, before[f] === stored[f] ? typed[f] : stored[f]]),
      ) as CareProfileFields,
    );
  });
  return form;
}
