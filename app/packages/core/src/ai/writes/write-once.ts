// A write of the AI client answers its retry (US-QS-03, issue 3406): the same Idempotency-Key with the same arguments gets the
// first answer before a reference is resolved. The write itself can make its own arguments unresolvable (a location named by
// the name it just lost), and the keeper can change the entry in between. The app's operation keeps its own key (FR-KI-14).
import { defineOperation, execute, ok, type IdempotencyStore, type Result } from "../../kernel";

export interface OnceCall {
  readonly userId: string;
  /** The write tool; its retries are kept apart from the operation's own (`ai.<tool>`). */
  readonly write: string;
  /** `<domain>.<verb>` of the app's operation, for the log. */
  readonly operation: string;
  /** The arguments as the client sent them. */
  readonly input: unknown;
  readonly key: string;
  readonly record: (effect: string) => Promise<void>;
}

/** Runs the write once per key; an answer that ran nothing is logged here, everything else by the write (FR-KI-19). */
export async function writeOnce<A>(
  idempotency: IdempotencyStore,
  call: OnceCall,
  run: () => Promise<Result<A>>,
): Promise<Result<A>> {
  let ran = false;
  const operation = defineOperation({
    name: `ai.${call.write}`,
    schema: (input: unknown) => ok(input),
    run: () => {
      ran = true;
      return run();
    },
  });
  const r = await execute(
    operation,
    { idempotency },
    { context: { userId: call.userId }, input: call.input, idempotencyKey: call.key },
  );
  if (!ran) await call.record(r.ok ? `repeated: ${call.operation}` : `refused: ${r.error.code}`);
  return r;
}
