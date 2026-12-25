// What goes when the keeper really leaves (US-QS-30). The sign-out dialog of the signed-in frame sets the slot, the
// sign-out press takes it, and the session runs the sign-out through `whenLeft`. The entry chunk carries only this file
// (DS-08).

/** Set by the sign-out dialog once the keeper confirmed; `takeDrop` takes it. */
export const leaving: { drop?: (() => void) | undefined } = {};

/**
 * Read and cleared by the sign-out press itself, so nothing is left in the slot for a later action: an ignored or failed
 * press takes it along, and "Konto wechseln" never deletes.
 */
export function takeDrop(): (() => void) | undefined {
  const drop = leaving.drop;
  leaving.drop = undefined;
  return drop;
}

/**
 * Runs a sign-out and drops what the dialog named only when it really happens: when it resolves or the page leaves for the
 * sign-in service. A sign-out that fails keeps everything.
 */
export function whenLeft<T>(leave: () => Promise<T>, drop?: () => void): Promise<T> {
  if (!drop) return leave();
  window.addEventListener("pagehide", drop, { once: true });
  const stop = () => window.removeEventListener("pagehide", drop);
  return leave().then(
    (value) => {
      stop();
      drop();
      return value;
    },
    (error: unknown) => {
      stop();
      throw error;
    },
  );
}
