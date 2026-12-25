import { useId } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useWatch } from "react-hook-form";
import type { CareProfileChanges, CareProfileEntry } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { FormBar } from "@/shared/ui/form-bar";
import { FormBarRegion } from "@/shared/ui/form-bar.page";
import { texts } from "@/shared/lib/text-rules/texts";
import { SpeciesName } from "@/shared/species-name/species-name";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { changesOf, draftOf } from "../../care-profile-draft";
import type { Lists } from "../care-profile-sections/care-profile-sections";
import { careProfileSchema, type CareProfileFields } from "../../../specimens/model/schemas";
import table from "./care-profile-card.de.json";
import { ProfileFields } from "./profile-fields/profile-fields";
import { useUnsavedProfile } from "./use-unsaved-profile";

const ui = texts(table);

const activeText = (count: number) => ui(count === 1 ? "active.one" : "active.other", { count });

export type Save = (changes: CareProfileChanges, success: string) => void;

/** The dormancy fields in the order of the form: an incomplete pair is pointed out at the first empty one. */
const DORMANCY_FIELDS = ["fromMonth", "fromDay", "untilMonth", "untilDay"] as const;

/** The species, the count of its active plants and the mark when my deviation holds. */
function CardHeading({ entry }: { entry: CareProfileEntry }) {
  return (
    <TextPair>
      {/* The count and the mark break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
      <SpeciesName
        as="h3"
        id={`profile-${entry.speciesId}`}
        titleClassName="text-base"
        scientific={entry.speciesLatinName}
        german={entry.speciesGermanName}
        meta={[
          activeText(entry.activeSpecimens),
          entry.deviates && " · ",
          entry.deviates && <strong key="deviates">{ui("deviates")}</strong>,
        ]}
      />
    </TextPair>
  );
}

/** The care profile of one species: catalog value and my deviation per field (US-BES-09). */
export function CareProfileCard(props: {
  entry: CareProfileEntry;
  lists: Lists;
  busy: boolean;
  /** How many writes of the page were refused: a refusal since the last save keeps its input unsaved. */
  failures: number;
  onSave: Save;
  onCancel?: (() => void) | undefined;
}) {
  const { entry, busy } = props;
  const formId = useId();
  const initial = draftOf(entry);
  const form = useFieldForm<CareProfileFields>({
    resolver: zodResolver(careProfileSchema),
    defaultValues: initial,
  });
  const draft = useWatch({ control: form.control }) as CareProfileFields;
  const name = entry.speciesName;
  const outcome = changesOf(initial, draft);
  // A value that differs, complete or not, is unsaved input until a save has taken it (SG-FORM-06).
  const changed = Boolean(outcome.changes || outcome.problem);
  const handIn = useUnsavedProfile(draft, changed, { running: busy, failures: props.failures });
  const reset = (changes: CareProfileChanges, label: string) =>
    props.onSave(changes, ui("resetDone", { label, name }));
  const submit = form.handleSubmit((values) => {
    const result = changesOf(initial, values);
    if (result.problem) {
      const first = DORMANCY_FIELDS.find((k) => values[k] === "") ?? "fromMonth";
      // `shouldFocus` scrolls the first empty dormancy field into view, so the message is seen (P-10).
      form.setError(first, { type: "problem", message: result.problem }, { shouldFocus: true });
    } else if (result.changes) {
      handIn();
      props.onSave(result.changes, ui("saved", { name }));
    }
  });
  const shared = { entry, control: form.control, reset, busy };
  return (
    <section className="min-w-0" aria-labelledby={`profile-${entry.speciesId}`}>
      <Stack dense>
        <CardHeading entry={entry} />
        <Form {...form}>
          <FormRoot id={formId} onSubmit={submit}>
            <FormBarRegion>
              <Stack>
                <ProfileFields shared={shared} lists={props.lists} />
                {/* "Abbrechen" and the one save: below `md` the bar stays at the top of the form (SG-FORM-02); filled once a value changed (US-QS-32, issue 1969). */}
                <FormBar
                  formId={formId}
                  confirmName={ui("confirm", { name })}
                  pending={busy}
                  disabled={!changed}
                  {...(props.onCancel ? { onCancel: props.onCancel } : {})}
                >
                  {ui("save")}
                </FormBar>
              </Stack>
            </FormBarRegion>
          </FormRoot>
        </Form>
      </Stack>
    </section>
  );
}
