import { useEffect, useRef, useState, type RefObject } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { SpeciesHit, ZoneStock } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { FormMoreFields } from "@/shared/ui/form.more-fields";
import { texts } from "@/shared/lib/text-rules/texts";
import { SpeciesPick, type PickedSpecies } from "../species-pick/species-pick";
import {
  ChoiceFields,
  GermanNameField,
  ImageFields,
  NameField,
  ZoneField,
} from "../wish-fields/wish-fields";
import type { WishFields } from "../../schemas";
import table from "../../wishlist.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

/**
 * Every optional field behind "Mehr Angaben": a value or a refusal opens it (P-10). The name is not among them, and nor
 * is the zone: the species and the zone are the short part of the form (SG-FORM-04, F-0171). The zone starts filled, so
 * it would open the group at once.
 */
const FOLDED: readonly (keyof WishFields)[] = ["german", "difficulty", "reasoning", "imageUrl"];
/** After a pick the German name is shown by the pick itself, so only the other fields open the group by their value. */
const FOLDED_AFTER_PICK = FOLDED.filter((name) => name !== "german");

/** What the keeper chose for the name of the wish: nothing yet, a species of the catalog, or a name of their own. */
type Choice = { kind: "none" } | { kind: "species"; species: PickedSpecies } | { kind: "own" };

/**
 * The refusal of the name stands where the keeper acts (SG-FORM-03): at "Art suchen" while nothing is chosen, at the pick when a
 * species is, and below the own name otherwise (that field carries it itself).
 */
function useNameFocus(
  form: UseFormReturn<WishFields>,
  kind: Choice["kind"],
  search: RefObject<HTMLInputElement | null>,
  change: RefObject<HTMLButtonElement | null>,
) {
  const message = form.formState.errors.name?.message;
  const submits = form.formState.submitCount;
  useEffect(() => {
    if (!message) return;
    if (kind === "none") search.current?.focus();
    else if (kind === "species") change.current?.focus();
    // The own name is a field of the form: its refusal takes the focus there (react-hook-form).
  }, [message, submits, kind, search, change]);
}

/** The choice of the name and its moves: a pick, an own name, and "Art ändern", which starts the search again. */
function useChoice(form: UseFormReturn<WishFields>) {
  const [choice, setChoice] = useState<Choice>({ kind: "none" });
  const search = useRef<HTMLInputElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const [searchAgain, setSearchAgain] = useState(0);
  useEffect(() => {
    if (choice.kind === "own") form.setFocus("name");
  }, [choice.kind, form]);
  useEffect(() => {
    if (searchAgain > 0) search.current?.focus();
  }, [searchAgain]);
  useNameFocus(form, choice.kind, search, change);
  return {
    choice,
    search,
    change,
    drop: () => {
      form.setValue("name", "", { shouldDirty: true });
      form.setValue("german", "");
      form.clearErrors("name");
      setChoice({ kind: "none" });
      setSearchAgain((n) => n + 1);
    },
    pick: (h: SpeciesHit) => {
      form.setValue("name", h.latinName, { shouldValidate: true, shouldDirty: true });
      form.setValue("german", h.germanName ?? "");
      setChoice({ kind: "species", species: { latin: h.latinName, german: h.germanName } });
    },
    // The searched text is the wish's own name: the name field takes it and the keeper types on there (issue 1964).
    own: (text: string) => {
      form.setValue("name", text, { shouldValidate: true, shouldDirty: true });
      setChoice({ kind: "own" });
    },
  };
}

/** The species pick as the main way, the free fields as the fallback below "Mehr Angaben" (US-QS-24, issue 1032). */
export function FieldGroups(props: {
  form: UseFormReturn<WishFields>;
  access: { api: string; token: () => Promise<string | undefined> };
  zones: readonly ZoneStock[];
}) {
  const { form } = props;
  const { choice, search, change, drop, pick, own } = useChoice(form);
  const nameError = form.formState.errors.name?.message ?? null;
  return (
    <>
      {choice.kind === "own" ? (
        <Stack dense>
          <NameField control={form.control} />
          <Button type="button" variant="plain" className="self-start" onClick={drop}>
            {ui("pick.change")}
          </Button>
        </Stack>
      ) : (
        <SpeciesPick
          {...props.access}
          chosen={choice.kind === "species" ? choice.species : null}
          error={choice.kind === "species" ? nameError : nameError ? ui("pick.required") : null}
          searchRef={search}
          changeRef={change}
          onChange={drop}
          onPick={pick}
          onOwnName={own}
        />
      )}
      <ZoneField control={form.control} zones={props.zones} />
      <FormMoreFields
        control={form.control}
        names={choice.kind === "species" ? FOLDED_AFTER_PICK : FOLDED}
        forced={Boolean(form.formState.errors.german)}
      >
        <GermanNameField control={form.control} />
        <ChoiceFields control={form.control} />
        <ImageFields control={form.control} />
      </FormMoreFields>
    </>
  );
}
