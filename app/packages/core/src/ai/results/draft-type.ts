import type { Result, Schema } from "../../kernel";

/** A kind of draft: the schema of the target operation and the way to adopt it through that operation. */
export interface DraftType {
  readonly schema: Schema<unknown>;
  /** Runs the validating operation of the form as the keeper; the key makes a repeat write once. */
  readonly adopt: (userId: string, content: unknown, key: string) => Promise<Result<unknown>>;
  /**
   * A refusal the operation would give anyway, checked before the draft is stored (species: `species.duplicate` with
   * the existing species, US-KI-11), so the client learns it at once instead of the keeper on adoption.
   */
  readonly check?: (userId: string, content: unknown) => Promise<Result<unknown>>;
  /** Gives up what the stored content names outside the draft, once it is adopted or discarded (a photo, US-KI-14). */
  readonly release?: (userId: string, content: unknown) => Promise<void>;
  /** Fields the server sets itself (US-KI-09); a client that delivers one is refused like an unknown field. */
  readonly serverSet?: readonly string[];
}
export type DraftTypes = Readonly<Record<string, DraftType>>;
