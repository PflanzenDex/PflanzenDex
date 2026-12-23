import type { useWriteAction, KeyScope, WriteSend } from "../../../shared/data";

export type Write = ReturnType<typeof useWriteAction>;

type Change = { send: WriteSend; success: string; scope: KeyScope };

/** Runs a change whose row says its result itself: the live region stays silent for the write, so it is heard once. */
export type Hushed = (run: () => Promise<void>) => Promise<void>;

/** Runs a write and resolves with whether the server saved it; a refusal shows as the alert of the layer (P-10). */
export async function answered(write: Write, change: Change): Promise<boolean> {
  let ok = false;
  await write.run(
    async (t, opts) => {
      const r = await change.send(t, opts);
      ok = r.ok;
      return r;
    },
    change.success,
    change.scope,
  );
  return ok;
}

/**
 * Runs a write that the view of its row says itself: the row shows the result with its undo and the live region says it
 * once, so the write stays quiet (`hushed`, US-QS-32, SG-FEED-02).
 */
export async function saved(write: Write, hushed: Hushed, change: Change): Promise<boolean> {
  let ok = false;
  await hushed(async () => {
    ok = await answered(write, change);
  });
  return ok;
}
