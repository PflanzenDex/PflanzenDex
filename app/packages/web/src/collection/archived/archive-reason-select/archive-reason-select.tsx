import { useId, useState } from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Label } from "@/shared/ui/label";
import { Select } from "@/shared/ui/select";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./archive-reason-select.de.json";
import { REASON_OPTIONS } from "./archive-reason-text";

const t = texts(table);

/** What the keeper picked and the stored reason it replaces: while the stored reason is still the old one, the pick stays shown. */
type Pick = { readonly from: string | null; readonly to: string | null };

/**
 * The control "Grund angeben" of an archived plant (US-BES-07, issue 1977): a native select (ADR 0007) that starts empty
 * with "Grund wählen (optional)", offers the reasons and saves at once, with no question and no button (SG-SHEET-05). The
 * empty entry clears the reason again. A reason the API or the AI client wrote as free text is no entry of the list, so it
 * is added as one: nothing the plant holds is hidden (P-10). The pick stays shown until the list reloads with the stored
 * reason, so the control does not jump back and forth; a refused write (`onChange` resolves `false`) puts the stored reason
 * back, and the caller shows the refusal in place.
 *
 * Where one plant has the page the label "Grund angeben" shows above the control; in the row of a list `subject` (the name of
 * the plant) names the control for a screen reader, "Grund angeben: <Name>", and the placeholder is its only visible text.
 */
export function ArchiveReasonSelect(props: {
  value: string | null;
  subject?: string;
  onChange: (reason: string | null) => Promise<boolean>;
}) {
  const id = useId();
  const [pick, setPick] = useState<Pick | null>(null);
  const [saving, setSaving] = useState(false);
  const stored = props.value?.trim() ? props.value : null;
  const shown = pick && pick.from === stored ? pick.to : stored;
  const options = shown !== null && !REASON_OPTIONS.some((o) => o === shown) ? [shown] : [];
  const choose = async (value: string) => {
    const to = value === "" ? null : value;
    setPick({ from: stored, to });
    setSaving(true);
    const saved = await props.onChange(to);
    setSaving(false);
    if (!saved) setPick(null);
  };
  return (
    <Stack dense>
      {props.subject === undefined && <Label htmlFor={id}>{t("label")}</Label>}
      <Select
        id={id}
        value={shown ?? ""}
        needsNetwork
        writing={saving}
        {...(props.subject === undefined
          ? {}
          : { "aria-label": t("labelFor", { name: props.subject }) })}
        onChange={(e) => void choose(e.target.value)}
      >
        <option value="">{t("placeholder")}</option>
        {[...REASON_OPTIONS, ...options].map((reason) => (
          <option key={reason} value={reason}>
            {reason}
          </option>
        ))}
      </Select>
    </Stack>
  );
}
