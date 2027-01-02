// The app's operation behind each write tool (US-KI-14, US-KI-15): how it is checked, run and drafted. The app hands them in.
import { ok, type Result, type Schema } from "../../kernel";
import type { CareWrite } from "./specs/care-write-specs";
import type { LightWrite } from "./specs/light-write-specs";
import type { SpecimenWrite } from "./specs/specimen-write-specs";

/**
 * How a write drafts whose input a draft must not hold as it is: a photo is processed and stored first, and the draft names it
 * (US-KI-14, QG-D3). Without it a draft holds the input itself.
 */
export interface DraftForm {
  /** The check of the content a draft stores; it runs again when the keeper adopts it. */
  readonly schema: Schema<unknown>;
  /** Prepares the content; `key` tells two drafts of the same content apart from two different ones. */
  readonly prepare: (
    userId: string,
    input: Readonly<Record<string, unknown>>,
  ) => Promise<
    Result<{ readonly content: Readonly<Record<string, unknown>>; readonly key: unknown }>
  >;
  readonly adopt: (userId: string, content: unknown, key: string) => Promise<Result<unknown>>;
  /** Gives up what `prepare` stored: the draft is adopted, discarded or a repeat of an open one. */
  readonly release: (userId: string, content: unknown) => Promise<void>;
}

/** The app's operation behind a write tool, bound to its idempotency store (P-03): the one the app route runs. */
export interface WriteRunner {
  /** `<domain>.<verb>` of the operation, e.g. `specimen.create`. */
  readonly name: string;
  readonly schema: Schema<unknown>;
  readonly run: (userId: string, input: unknown, key: string) => Promise<Result<unknown>>;
  readonly draft?: DraftForm;
  /**
   * What the operation would refuse beyond its schema; asked before a judgement of the AI, or a write whose spec says
   * `checksDraft`, is stored as a draft (US-KI-14).
   */
  readonly check?: (userId: string, input: unknown) => Promise<Result<unknown>>;
}
export type SpecimenWriteSource = Readonly<Record<SpecimenWrite, WriteRunner>>;
export type LightWriteSource = Readonly<Record<LightWrite, WriteRunner>>;
export type CareWriteSource = Readonly<Record<CareWrite, WriteRunner>>;
export type ClientWriteSource = SpecimenWriteSource & CareWriteSource & LightWriteSource;

/** The content a draft stores and its key: refused when adopting it would be, a photo is processed first. */
export async function preparedDraft(
  runner: WriteRunner,
  userId: string,
  { content, check }: { content: Readonly<Record<string, unknown>>; check: boolean },
) {
  const possible = check && runner.check ? await runner.check(userId, content) : ok(null);
  if (!possible.ok) return possible;
  return runner.draft ? runner.draft.prepare(userId, content) : ok({ content, key: content });
}
