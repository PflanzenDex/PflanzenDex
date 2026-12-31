import type { MergeCounts, MergePreview } from "@pflanzendex/core";
import { useCallback, useState } from "react";
import { useNavigate } from "react-router";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { refusalText } from "@/shared/lib/error-text";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { ConfirmAlert } from "@/shared/patterns/responsive/confirm-alert/confirm-alert";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { useSay } from "@/shared/platform/announcer/use-say";
import { nameInText, namedSpecies } from "@/shared/species-name/species-name";
import { Button } from "@/shared/ui/button";
import { entityKey, useInvalidate, useWriteAction } from "../../../../shared/data";
import { loadMergePreview, mergeEntries, type EntryPair } from "../../review-api";
import { REVIEW_KEY, type ReviewNotice } from "../../review-case/use-case-actions";
import table from "./merge-confirm.de.json";

const t = texts(table);
const plural = plurals(table);

const PREVIEW_KEY = ["catalog", "merge-preview"] as const;
/** Every cached read of an entry: the profile of the merged one now leads to the remaining one. */
const SPECIES_KEY = ["catalog", "species"] as const;
const SEARCH_KEY = ["catalog", "search"] as const;

/** What hangs on the entry that goes, in words; counts only, never whose rows they are (US-VAR-03, P-05). */
export function hangingText(counts: MergeCounts): string | null {
  const parts = (["specimens", "careProfiles", "wishes"] as const)
    .filter((key) => counts[key] > 0)
    .map((key) => plural.counted(key, counts[key]));
  if (parts.length === 0) return null;
  const last = parts.pop() ?? "";
  return parts.length === 0 ? last : t("and", { first: parts.join(", "), last });
}

const names = (preview: MergePreview) => ({
  from: preview.from.latinName,
  into: preview.into.latinName,
});

/** A sentence of the preview with the two names set in italics where they are scientific (SG-TYPE-06). */
const sentence = (text: string, preview: MergePreview) =>
  nameInText(
    text,
    [preview.from.latinName, preview.into.latinName].flatMap(
      (name) => namedSpecies(name, null) ?? [],
    ),
  );

/** Both entries and what moves, in sentences; the last one says that there is no way back. */
function Consequences({ preview }: { preview: MergePreview }) {
  const hanging = hangingText(preview.counts);
  const moves =
    hanging === null
      ? t("moves.none", { from: preview.from.latinName })
      : t("moves", { ...names(preview), parts: hanging });
  return (
    <Stack dense>
      <p className="m-0">{sentence(moves, preview)}</p>
      {preview.counts.careProfiles > 0 && (
        <p className="m-0">{sentence(t("profiles", names(preview)), preview)}</p>
      )}
      {preview.counts.wishes > 0 && (
        <p className="m-0">{sentence(t("wishesKept", names(preview)), preview)}</p>
      )}
      <p className="m-0">{sentence(t("keeps", names(preview)), preview)}</p>
      <p className="m-0 font-semibold">{t("final")}</p>
    </Stack>
  );
}

/** The merge itself behind one question (SG-BTN-03); a success leads back to the list, which says what happened (P-10). */
function useMerge(api: string, token: () => Promise<string | undefined>, pair: EntryPair) {
  const navigate = useNavigate();
  const reviewChanged = useInvalidate(REVIEW_KEY);
  const speciesChanged = useInvalidate(SPECIES_KEY);
  const searchChanged = useInvalidate(SEARCH_KEY);
  const changed = useCallback(async () => {
    await Promise.all([reviewChanged(), speciesChanged(), searchChanged()]);
  }, [reviewChanged, speciesChanged, searchChanged]);
  const action = useWriteAction(token, changed, useSay());
  const run = (notice: string) =>
    void action.run(
      async (tok, options) => {
        const r = await mergeEntries(api, tok, pair, options);
        if (r.ok) {
          const state = { notice } satisfies ReviewNotice;
          void navigate(PATHS.review, { replace: true, state });
        }
        return r;
      },
      notice,
      entityKey("species", pair.fromId, `merge:${pair.intoId}`),
    );
  return { run, running: action.running, error: action.error };
}

function Confirm(props: {
  api: string;
  token: () => Promise<string | undefined>;
  preview: MergePreview;
  pair: EntryPair;
}) {
  const { preview } = props;
  const [asking, setAsking] = useState(false);
  const merge = useMerge(props.api, props.token, props.pair);
  return (
    <Stack dense>
      <Consequences preview={preview} />
      <Button
        type="button"
        variant="destructive-plain"
        size="touch"
        onClick={() => setAsking(true)}
      >
        {t("action")}
      </Button>
      <ConfirmAlert
        open={asking}
        title={t("alert.title", names(preview))}
        text={t("final")}
        confirmLabel={t("alert.confirm")}
        destructive
        busy={merge.running}
        error={merge.error ? refusalText(merge.error) : undefined}
        onCancel={() => setAsking(false)}
        onConfirm={() => merge.run(t("done", names(preview)))}
      />
    </Stack>
  );
}

/**
 * The second step of the merge (US-VAR-03): what would happen, read from the server, and the button that does it. A pair
 * the server refuses says why here, at the two picks, and offers no button.
 */
export function MergeConfirm(props: {
  api: string;
  token: () => Promise<string | undefined>;
  pair: EntryPair;
}) {
  const { api, token, pair } = props;
  const load = useCallback((tok: string) => loadMergePreview(api, tok, pair), [api, pair]);
  return (
    <GroupedList label={t("section")} free>
      <div className="min-w-0 rounded-card bg-card p-3">
        <LoadFrame
          queryKey={[...PREVIEW_KEY, pair.fromId, pair.intoId]}
          token={token}
          load={load}
          loadingText={t("loading")}
          fresh
        >
          {(preview: MergePreview) => (
            <Confirm api={api} token={token} preview={preview} pair={pair} />
          )}
        </LoadFrame>
      </div>
    </GroupedList>
  );
}
