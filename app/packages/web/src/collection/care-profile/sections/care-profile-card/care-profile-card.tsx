import { useId } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useWatch } from "react-hook-form";
import type { CareProfileChanges, CareProfileEntry } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { FormBar } from "@/shared/ui/form-bar";
import { texts } from "@/shared/lib/text-rules/texts";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { changesOf, draftOf } from "../../care-profile-draft";
import type { Lists } from "../care-profile-sections/care-profile-sections";
import { Quiet } from "../../../specimens/cards/parts/parts";
import { careProfileSchema, type CareProfileFields } from "../../../specimens/model/schemas";
import table from "./care-profile-card.de.json";
import { ProfileFields } from "./profile-fields/profile-fields";

const ui = texts(table);

const activeText = (count: number) => ui(count === 1 ? "active.one" : "active.other", { count });

export type Save = (changes: CareProfileChanges, success: string) => void;

/** The dormancy fields in the order of the form: an incomplete pair is pointed out at the first empty one. */
const DORMANCY_FIELDS = ["fromMonth", "fromDay", "untilMonth", "untilDay"] as const;

/** The species, the count of its active plants and the mark when my deviation holds. */
function CardHeading({ entry }: { entry: CareProfileEntry }) {
  return (
    <TextPair>
      <h3 id={`profile-${entry.speciesId}`} className="text-base font-semibold">
        {entry.speciesName}
      </h3>
      {/* The count and the mark break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
      <Quiet>
        {metaParts(
          <>
            {activeText(entry.activeSpecimens)}
            {entry.deviates && " · "}
            {entry.deviates && <strong>{ui("deviates")}</strong>}
          </>,
        )}
      </Quiet>
    </TextPair>
  );
}

/** The care profile of one species: catalog value and my deviation per field (US-BES-09). */
export function CareProfileCard(props: {
  entry: CareProfileEntry;
  lists: Lists;
  busy: boolean;
  onSave: Save;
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
  const reset = (changes: CareProfileChanges, label: string) =>
    props.onSave(changes, ui("resetDone", { label, name }));
  const submit = form.handleSubmit((values) => {
    const result = changesOf(initial, values);
    if (result.problem) {
      const first = DORMANCY_FIELDS.find((k) => values[k] === "") ?? "fromMonth";
      // `shouldFocus` scrolls the first empty dormancy field into view, so the message is seen (P-10).
      form.setError(first, { type: "problem", message: result.problem }, { shouldFocus: true });
    } else if (result.changes) {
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
            <Stack>
              <ProfileFields shared={shared} lists={props.lists} name={name} />
              {/* "Abbrechen" and the one save stand after the last field, in the bar of a phone sheet; filled once a value changed (US-QS-32, issue 1969). */}
              <FormBar
                formId={formId}
                confirmName={ui("confirm", { name })}
                pending={busy}
                disabled={!(outcome.changes || outcome.problem)}
              >
                {ui("save")}
              </FormBar>
            </Stack>
          </FormRoot>
        </Form>
      </Stack>
    </section>
  );
}
