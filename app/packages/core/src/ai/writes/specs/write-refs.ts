// What the spec of a write tool of the AI client says (US-KI-14, US-KI-15): its references, which the server resolves by id
// or by name (FR-KI-15), and the fields that go to the operation as they are.

/** The longest reference the server resolves (the read tools take the same, US-KI-11). */
export const REFERENCE_LENGTH = { min: 1, max: 200 } as const;

export type RefKind =
  "species" | "specimen" | "location" | "lightZone" | "treatment" | "measurement";

/** A reference argument: what it names, the id field of the operation it fills and whether it is a list of them. */
export interface Ref {
  readonly kind: RefKind;
  readonly to: string;
  readonly list?: true;
  /** The most entries a list takes; a longer list is refused before any entry is resolved (FR-KI-20). */
  readonly max?: number;
}

export interface WriteSpec {
  readonly refs: Readonly<Record<string, Ref>>;
  /** Fields of the operation taken as they are; the operation checks them. */
  readonly pass: readonly string[];
  /**
   * A draft stores today's local date when the keeper gave none: the day the client delivered the entry, not the day it
   * is adopted (US-KI-09, NFR-08).
   */
  readonly draftDate?: true;
  /**
   * The argument with which the client declares that the AI judged a value itself: with `true` the call is a draft whatever
   * the right, because only the keeper accepts a judgement of the AI (KI-R3, US-KI-14).
   */
  readonly judged?: string;
  /**
   * A draft is stored only if the operation would take it now (`WriteRunner.check`): the client learns a refusal at once,
   * not the keeper on adoption (US-KI-03).
   */
  readonly checksDraft?: true;
  /** A change that keeps what the client leaves out (`changeRunner`): only its target is a required argument. */
  readonly keeps?: true;
}

/** The light zone an entry gets; `null` takes it away. */
export const ZONE: Ref = { kind: "lightZone", to: "lightZoneId" };
