// What goes when the keeper really leaves (US-QS-30). The sign-out dialog of the signed-in frame sets the slot, the session
// runs the sign-out through `whenLeft`. The entry chunk carries only this file (DS-08).

/** Set by the sign-out dialog once the keeper confirmed; `whenLeft` takes it. */
export const leaving: { drop?: (() => void) | undefined } = {};

/**
 * Runs a sign-out and drops what the dialog named only when it really happens: when it resolves or the page leaves for the
 * sign-in service. A sign-out that fails keeps everything.
 */
export function whenLeft<T>(leave: () => Promise<T>): Promise<T> {
  const drop = leaving.drop;
  leaving.drop = undefined;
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
