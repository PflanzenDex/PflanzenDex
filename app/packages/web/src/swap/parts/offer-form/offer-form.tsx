import { SPECIMEN_STATUS_ARCHIVED } from "@pflanzendex/core";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ADD_PLANT_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { FormBar } from "@/shared/ui/form-bar";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { errorText } from "@/shared/lib/error-text";
import type { OwnSpecimenRow } from "../../api/offers-api";
import { OfferFriendsLine } from "./friends-line/friends-line";
import { OfferFields } from "./offer-fields/offer-fields";
import { OfferNotices } from "./offer-notices/offer-notices";
import { useOfferForm } from "./use-offer-form";
import table from "../../swap.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** The result or the refusal of a write of this dialog, above the fields. */
function WriteNotes({ write }: { write: ReturnType<typeof useOfferForm>["write"] }) {
  return (
    <>
      {write.message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {write.message}
        </p>
      )}
      {write.error && (
        <Banner variant="error" onDismiss={write.error.dismiss}>
          {errorText(write.error.code)}
        </Banner>
      )}
    </>
  );
}

/**
 * The dialog "Angebot anlegen" (US-SOZ-08): choose a specimen, type and mode, a wish and a note; before anything is
 * written it shows what friends will learn (health details without agent and notes, the dormancy phase), asks for the
 * sharing when the specimen is private, asks for an explicit confirmation when a treatment is open, and shows the plant
 * law notice (FR-SOZ-09: informs, never blocks).
 */
export function OfferForm(props: {
  api: string;
  token: Token;
  specimens: readonly OwnSpecimenRow[];
  onChanged: () => void;
  /** The offer was created: the host closes the layer and says `message` to the live region (issue 1696, US-QS-32). */
  /** `stays`: the form still shows what it sent, so its layer may close (US-QS-32). */
  onCreated?: (message: string, stays: boolean) => void;
}) {
  const s = useOfferForm(props.api, props.token, props.onChanged, props.onCreated);
  useUnsavedInput(s.dirty);
  if (!props.specimens.some((x) => x.status !== SPECIMEN_STATUS_ARCHIVED))
    // Nothing to offer yet: say so and name the one step, instead of a form with an empty choice (SG-STATE-01, F-0275).
    return (
      <EmptySection
        text={t("offerForm.noPlant")}
        action={{ label: t("offerForm.createPlant"), to: ADD_PLANT_PATH }}
      />
    );
  return (
    // The layer "Angebot anlegen" already names the form, so the section has no heading of its own (US-QS-24, issue 1032).
    <section aria-label={t("exchange.offer")} className="min-w-0">
      <Stack>
        <WriteNotes write={s.write} />
        <Stack>
          <OfferFields specimens={props.specimens} value={s.fields} onChange={s.setFields} />
          {s.fields.specimenId === "" && (
            <p className="text-muted-foreground">{t("offerForm.pick")}</p>
          )}
          {s.preview.status === "error" && (
            <Banner
              variant="error"
              action={{ label: t("offerForm.retry"), onClick: s.preview.retry }}
            >
              {t("offerForm.previewFailed")}
            </Banner>
          )}
          {s.fields.specimenId !== "" && <OfferFriendsLine />}
          {s.p && (
            <OfferNotices
              preview={s.p}
              confirm={s.confirm}
              busy={s.write.running}
              onConfirm={s.setConfirm}
              onShare={s.share}
            />
          )}
          {/* The offer stands after the last field with "Abbrechen", in the bar of a phone sheet, never in a sticky footer (US-QS-32, SG-SHEET-04). */}
          <FormBar
            confirmName={t("offerForm.submitName")}
            onConfirm={() => void s.submit()}
            disabled={!s.ready}
            pending={s.write.running}
          >
            {t("offerForm.submit")}
          </FormBar>
        </Stack>
      </Stack>
    </section>
  );
}
