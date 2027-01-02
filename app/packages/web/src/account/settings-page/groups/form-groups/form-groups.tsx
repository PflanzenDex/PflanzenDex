import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useId, useState, type FormEvent, type ReactNode } from "react";
import { type Control, type Path } from "react-hook-form";
import { FormBar } from "@/shared/ui/form-bar";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { deviceTimeZone, type ApiError } from "../../../../shared/data";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { useServerRefusal } from "@/shared/ui/form.server-refusal";
import { toProfile, toProfileFields, type ProfileFields as Fields } from "../../../schemas";
import { fixText, groupSchema } from "./group-rules";
import { BufferField, NameFields, ThresholdsField } from "../../../settings-fields/settings-fields";
import { useLayer, useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./form-groups.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { ProfileSaver } from "../profile-saver";
import { PROFILE_LAYER, SETTINGS_LAYER } from "../../../index";

const t = texts(table);

type Key = "displayName" | "timeZone" | "replenishBuffer" | "positionThresholds";

/** The form fields a key stands for: the four threshold fields of "positionThresholds" (US-LIC-03). */
function fieldPathsOf(key: Key): Path<Fields>[] {
  return key === "positionThresholds"
    ? [0, 1, 2, 3].map((i) => `positionThresholds.${i}` as const)
    : [key];
}

/**
 * The form of one group and its save: the group's fields go onto the stored profile; a refusal marks them (P-10). The
 * result of a save is said by the announcer and shows nowhere else: the saved value is the result, and the layer closes on
 * it (SG-FEED-01, SG-FEED-05, F-0086). While the group is `inactive` (it saves, or nothing changed) a submit sends nothing
 * and says nothing (Q-42). The button is `aria-disabled`, not `disabled`, so it keeps the focus (PF-045); Enter in a field
 * submits the form too, so the guard sits here and not on the button.
 */
function useGroupForm(
  saver: ProfileSaver,
  keys: readonly Key[],
  layerId: string,
  fromDevice: boolean,
) {
  const form = useFieldForm<Fields>({
    resolver: zodResolver(groupSchema(saver.saved.displayName)),
    defaultValues: toProfileFields(saver.saved, deviceTimeZone()),
  });
  const announce = useAnnounce();
  const layer = useLayer(layerId);
  const [error, setError] = useState<ApiError | null>(null);
  const fieldsOf = useCallback(
    (e: ApiError) =>
      keys.filter((k) => e.details?.some((d) => d.field === k)).flatMap(fieldPathsOf),
    [keys],
  );
  const { alertText, alertRef } = useServerRefusal(error, form.setError, fieldsOf, fixText);

  // A group has nothing to save while its form is clean (the device's zone counts as to be saved).
  const nothingToSave = !(form.formState.isDirty || fromDevice);
  const held = saver.saving || nothingToSave;

  const submit = form.handleSubmit(
    async (values) => {
      const own = Object.fromEntries(keys.map((k) => [k, values[k]])) as Partial<Fields>;
      const next = toProfile({ ...toProfileFields(saver.saved, null), ...own }, saver.saved);
      const r = await saver.save(next);
      if (!r) return;
      setError(r.ok ? null : r.error);
      if (r.ok) {
        announce?.announce(t("saved"));
        form.reset(toProfileFields(r.value, null));
        // The saved value is the result: the layer closes and the list shows it (F-0086, Q-42).
        layer.closeLayer();
      }
    },
    () => announce?.announce(t("invalid")),
  );
  const send = (event: FormEvent<HTMLFormElement>) => {
    if (held) return;
    return submit(event);
  };
  return { form, alertText, alertRef, send, nothingToSave };
}

/**
 * One group of the settings with its own "Sichern" (US-QS-17): the form holds the whole profile, but only the
 * fields of the group are taken over, onto the stored profile (the API saves the profile as a whole). A refusal that
 * names one of the group's fields marks it; any other refusal is an alert (P-10); the input stays. The button is
 * `aria-disabled` while the group is inactive, never `disabled`, so the focus stays on it (US-QS-32, PF-045); a save
 * closes the layer `layerId` (F-0086).
 */
function GroupForm(props: {
  label: string;
  keys: readonly Key[];
  layerId: string;
  saver: ProfileSaver;
  fromDevice?: boolean;
  children: (control: Control<Fields>) => ReactNode;
}) {
  const { saver, keys } = props;
  const formId = useId();
  const fromDevice = props.fromDevice === true;
  const { form, alertText, alertRef, send, nothingToSave } = useGroupForm(
    saver,
    keys,
    props.layerId,
    fromDevice,
  );
  // Typed input that is not saved asks before the layer of the group closes (US-QS-32).
  useUnsavedInput(form.formState.isDirty);

  return (
    <Form {...form}>
      <FormRoot id={formId} aria-label={props.label} onSubmit={send}>
        <Stack>
          {props.children(form.control)}
          {alertText !== null && (
            <Banner variant="error" tabIndex={-1} ref={alertRef}>
              {alertText}
            </Banner>
          )}
          {/* "Abbrechen" and "Sichern" stand after the last field, in the bar of a phone sheet, never in a sticky footer (US-QS-32, SG-SHEET-04). */}
          <FormBar formId={formId} inactive={nothingToSave} pending={saver.saving} needsNetwork>
            {t("save")}
          </FormBar>
        </Stack>
      </FormRoot>
    </Form>
  );
}

const PROFILE_KEYS: readonly Key[] = ["displayName", "timeZone"];
const WISHLIST_KEYS: readonly Key[] = ["replenishBuffer"];
const LIGHT_KEYS: readonly Key[] = ["positionThresholds"];

/** Group "Profil": display name and time zone (US-ACC-02); the zone is prefilled from the device until chosen. */
export function ProfileGroup({ saver }: { saver: ProfileSaver }) {
  const fromDevice = saver.saved.timeZone === null;
  return (
    <GroupForm
      label={t("profile.label")}
      keys={PROFILE_KEYS}
      layerId={PROFILE_LAYER}
      saver={saver}
      fromDevice={fromDevice}
    >
      {(control) => <NameFields control={control} fromDevice={fromDevice} />}
    </GroupForm>
  );
}

/** Group "Wunschliste": the buffer of the wishlist warning (US-WUN-02). */
export function WishlistGroup({ saver }: { saver: ProfileSaver }) {
  return (
    <GroupForm
      label={t("wishlist.label")}
      keys={WISHLIST_KEYS}
      layerId={SETTINGS_LAYER.wishlist}
      saver={saver}
    >
      {(control) => <BufferField control={control} />}
    </GroupForm>
  );
}

/** Group "Licht": the thresholds of the position recommendation (US-LIC-03). */
export function LightGroup({ saver }: { saver: ProfileSaver }) {
  return (
    <GroupForm
      label={t("light.label")}
      keys={LIGHT_KEYS}
      layerId={SETTINGS_LAYER.light}
      saver={saver}
    >
      {(control) => <ThresholdsField control={control} />}
    </GroupForm>
  );
}
