import { useId, useState } from "react";
import { WISH_LIMITS, type CandidateList, type DuplicateWish } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button.with-write";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey, useWriteAction, type Response } from "../../../shared/data";
import { removeDuplicateWish, renameWish } from "../../wishlist-api";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import table from "../../wishlist.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";

const t = texts(table);

type Token = () => Promise<string | undefined>;
type Hint = { text: string; nextAction: string };

/** Rename and delete of the duplicates (FR-WUN-06, issue 303): the answer says what happened and what comes next (P-09, P-10). */
export function useRepair(
  api: string,
  token: Token,
  onWritten: () => void,
  onRun: (id: string) => void,
) {
  const write = useWriteAction(token, onWritten);
  const [done, setDone] = useState<Hint | null>(null);
  const finish = (r: Response<{ hint: Hint }>) => {
    setDone(r.ok ? r.value.hint : null);
    return r;
  };
  return {
    rename: (w: DuplicateWish, name: string) => {
      onRun(w.id);
      void write.run(
        async (tok, opts) => {
          const label = t("queued.rename", { name });
          return finish(await renameWish(api, tok, { wishId: w.id, name }, { ...opts, label }));
        },
        "",
        // Set-state with a typed name (free text): the operation only, the name is the body (US-QS-03).
        entityKey("wish", w.id, "rename"),
      );
    },
    remove: (w: DuplicateWish) => {
      onRun(w.id);
      void write.run(
        async (tok, opts) => {
          const label = t("queued.remove", { name: w.title });
          return finish(await removeDuplicateWish(api, tok, w.id, { ...opts, label }));
        },
        "",
        entityKey("wish", w.id, "remove"),
      );
    },
    done,
    running: write.running,
    error: write.error,
  };
}

type Repair = ReturnType<typeof useRepair>;

function Confirm(props: { w: DuplicateWish; repair: Repair; onCancel: () => void }) {
  const { w, repair } = props;
  return (
    <Stack dense>
      <p className="m-0">{t("dup.confirm")}</p>
      <ControlRow>
        <Button
          type="button"
          variant="destructive"
          size="touch"
          writing={repair.running}
          aria-label={t("dup.deleteLabel", { title: w.title })}
          onClick={() => repair.remove(w)}
        >
          {t("dup.delete")}
        </Button>
        <Button type="button" variant="plain" size="touch" onClick={props.onCancel}>
          {t("dup.cancel")}
        </Button>
      </ControlRow>
    </Stack>
  );
}

/** The wish itself: a field for the new name, "Umbenennen", and "Löschen" that asks before it deletes (P-10). */
function Repairs({ w, repair }: { w: DuplicateWish; repair: Repair }) {
  const field = useId();
  const [name, setName] = useState(w.name);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // A typed name that is not sent yet: a step to a neighbour or another way out asks before it is dropped (SG-FORM-06).
  useUnsavedInput(name.trim() !== w.name);
  const send = () => {
    if (name.trim() === "") return setProblem(t("dup.problem"));
    setProblem(null);
    repair.rename(w, name.trim());
  };
  return (
    <Stack dense>
      <Stack dense>
        <Label htmlFor={field}>
          {nameInText(t("dup.field", { title: w.title }), namedSpecies(w.name, w.german))}
        </Label>
        <Input
          id={field}
          value={name}
          maxLength={WISH_LIMITS.name.max}
          autoComplete="off"
          invalid={problem !== null}
          onChange={(e) => setName(e.target.value)}
        />
        {problem && (
          <p role="alert" className="m-0 text-destructive">
            {problem}
          </p>
        )}
      </Stack>
      <ControlRow>
        <Button
          type="button"
          variant="tinted"
          size="touch"
          writing={repair.running}
          aria-label={t("dup.renameLabel", { title: w.title })}
          onClick={send}
        >
          {t("dup.rename")}
        </Button>
        {asking ? (
          <Confirm w={w} repair={repair} onCancel={() => setAsking(false)} />
        ) : (
          <Button
            type="button"
            variant="destructive-plain"
            size="touch"
            writing={repair.running}
            aria-label={t("dup.deleteLabel", { title: w.title })}
            onClick={() => setAsking(true)}
          >
            {t("dup.delete")}
          </Button>
        )}
      </ControlRow>
    </Stack>
  );
}

/**
 * The note at a wish that shares its name with another open wish after folding (migration 0020, FR-WUN-06, issue 303, Q-110):
 * the hint of the list says what is wrong and what to do (P-09), and the wish can be renamed or deleted right there. A wish
 * without a duplicate has no note. The list shows the same fact as one word in the meta line of the row.
 */
export function DuplicateNote(props: { wishId: string; list: CandidateList; repair: Repair }) {
  const heading = useId();
  const { list, repair } = props;
  const w = list.duplicates.find((d) => d.id === props.wishId);
  if (!w || !list.duplicateHint) return null;
  return (
    <section
      aria-labelledby={heading}
      className="min-w-0 break-words rounded-card bg-card p-3 text-card-foreground forced-colors:border forced-colors:border-[CanvasText]"
    >
      <Stack dense>
        <h2 id={heading} className="m-0 text-base font-semibold">
          {t("wish.duplicate")}
        </h2>
        <p className="m-0">{list.duplicateHint.text}</p>
        <p className="m-0 font-semibold">{list.duplicateHint.nextAction}</p>
        <Repairs w={w} repair={repair} />
      </Stack>
    </section>
  );
}
