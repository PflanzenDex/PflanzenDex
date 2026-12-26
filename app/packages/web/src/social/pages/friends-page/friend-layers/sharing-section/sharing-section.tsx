import { useState } from "react";
import type { SharingRow } from "@pflanzendex/core";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { isOnline } from "@/shared/platform/browser/network";
import { texts } from "@/shared/lib/text-rules/texts";
import { accountKey, entityKey, useWriteAction } from "../../../../../shared/data";
import {
  setSpecimenPhotos,
  setSpecimenSharing,
  type FriendsData,
} from "../../../../api/friends-api";
import type { PlantCards } from "../../../../api/plant-photos-api";
import { SharingPanel } from "../../../../parts/sharing-panel/sharing-panel";
import table from "../../../../social.de.json";
import { activeSpecies, queueAll, restoreShares, shareAll } from "./sharing-bulk";
import { Outcome } from "../outcome/outcome";

const tx = texts(table);

type Token = () => Promise<string | undefined>;
type Sharing = ReturnType<typeof useWriteAction>;

/** The share or the withdrawal of one plant (US-SOZ-04); the page reloads after the write. */
function writeShare(sharing: Sharing, api: string, specimenId: string, share: boolean) {
  void sharing.run(
    (t, opts) => setSpecimenSharing(api, t, { specimenId, share }, opts),
    tx(share ? "sharing.done.share" : "sharing.done.withdraw"),
    entityKey("specimen", specimenId, `share:${share}`),
  );
}

/**
 * The photo choice of a shared plant (US-SOZ-14 SP-2): the share stays on, only `photos` changes. A refusal leaves the
 * switch where it was and the outcome says so (SP-8, P-10); a success reloads the page, so the preview reads again.
 */
function writePhotos(sharing: Sharing, api: string, specimenId: string, photos: boolean) {
  void sharing.run(
    (t, opts) => setSpecimenPhotos(api, t, { specimenId, photos }, opts),
    tx(photos ? "sharing.photoOn" : "sharing.photoOff"),
    entityKey("specimen", specimenId, `photos:${photos}`),
  );
}

const WITHDRAWN = "share-all";
/** The result of a withdrawal is said by its undo row, so the write says nothing itself (the undo row is the place, SG-FEED-03). */
const SAID_BY_UNDO = () => undefined;

/**
 * "Alle zurückziehen" at once (Q-147, SG-FEED-03): the write goes first, then "Alle zurückgezogen · Rückgängig" stands in place
 * for 8 s. The plants that were shared before are kept with it, so the undo shares exactly those again, photo choices
 * included. A refusal shows in place and holds no undo (P-10).
 */
function useWithdrawAll(props: { api: string; token: Token; onWritten: () => void }) {
  const { api } = props;
  const undo = useUndo<readonly SharingRow[]>();
  const announce = useAnnounce();
  const write = useWriteAction(props.token, props.onWritten, SAID_BY_UNDO);
  const withdraw = (
    species: ReturnType<typeof activeSpecies>,
    before: readonly SharingRow[],
    onPartial: (text: string) => void,
  ) =>
    void write.run(
      async (t, opts) => {
        const r = await shareAll(api, t, opts, { species, share: false, onPartial });
        if (r.ok)
          undo.hold(
            [{ key: WITHDRAWN, group: WITHDRAWN, item: before, index: 0, undoable: true }],
            tx("sharing.bulk.withdrawn"),
          );
        return r;
      },
      tx("sharing.bulk.withdrawn"),
      accountKey(`share-all:false:${species.map((s) => s.speciesId).join(",")}`),
    );
  const restore = (before: readonly SharingRow[]) =>
    void write.run(
      async (t, opts) => {
        const r = await restoreShares(api, t, opts, before);
        if (r.ok) {
          undo.release(WITHDRAWN);
          announce?.announce(tx("sharing.bulk.restored"));
        }
        return r;
      },
      tx("sharing.bulk.restored"),
      accountKey(`share-all:undo:${before.map((r) => r.specimenId).join(",")}`),
    );
  return { undo, write, withdraw, restore };
}

type Writes = { sharing: Sharing; all: ReturnType<typeof useWithdrawAll> };

/**
 * "Alle teilen" and "Alle zurückziehen" (US-SOZ-04): offline both are queued, a withdrawal runs with its undo, a share runs
 * as one write. `partial` says how far a refused bulk action got; the page reloads, so the switches show the real state (P-10).
 */
function useSetAll(
  props: { api: string; token: Token; data: FriendsData; onWritten: () => void },
  w: Writes,
) {
  const { api, data } = props;
  const announce = useAnnounce();
  const [partial, setPartial] = useState<string | null>(null);
  const setAll = (share: boolean) => {
    const species = activeSpecies(data);
    setPartial(null);
    if (!isOnline()) {
      const bulk = { api, announce, token: props.token, after: props.onWritten };
      void w.sharing.runQuiet((key) => queueAll({ ...bulk, key, species, share }));
      return;
    }
    if (!share) return w.all.withdraw(species, data.shared, setPartial);
    void w.sharing.run(
      (t, opts) => shareAll(api, t, opts, { species, share, onPartial: setPartial }),
      tx("sharing.done.shareAll"),
      accountKey(`share-all:true:${species.map((s) => s.speciesId).join(",")}`),
    );
  };
  return { partial, setAll };
}

/** The sharing panel with its own writes and their outcome (US-SOZ-04): one request at a time, the page reloads after each. */
export function SharingSection(props: {
  data: FriendsData;
  api: string;
  token: Token;
  onWritten: () => void;
  /** "Alles privat" is on: the rows are dimmed (F-0373). */
  paused?: boolean;
  /** The keeper's own photos and facts by plant for the rows; without them the rows show the placeholder. */
  photos?: PlantCards | undefined;
}) {
  const { api, data } = props;
  const sharing = useWriteAction(props.token, props.onWritten);
  const all = useWithdrawAll({ api, token: props.token, onWritten: props.onWritten });
  const { partial, setAll } = useSetAll(props, { sharing, all });
  const held = all.undo.held[0];
  const failure = sharing.error ?? all.write.error;
  return (
    <>
      <Outcome message={sharing.message} error={failure} />
      {partial && failure && (
        <p role="status" className="rounded-lg border border-border p-3">
          {partial}
        </p>
      )}
      <SharingPanel
        specimens={data.specimens}
        shared={data.shared}
        busy={sharing.running || all.write.running}
        paused={props.paused === true}
        {...(props.photos
          ? {
              photos: {
                access: { api, token: props.token },
                byPlant: props.photos.photos,
                facts: props.photos.facts,
              },
            }
          : {})}
        {...(held
          ? {
              note: (
                <UndoRow
                  result={held.result}
                  subject={tx("sharing.bulk.subject")}
                  busy={all.write.running}
                  needsNetwork
                  onUndo={() => all.restore(held.item)}
                />
              ),
            }
          : {})}
        onSet={(specimenId, share) => writeShare(sharing, api, specimenId, share)}
        onSetPhotos={(specimenId, photos) => writePhotos(sharing, api, specimenId, photos)}
        onSetAll={setAll}
      />
    </>
  );
}
