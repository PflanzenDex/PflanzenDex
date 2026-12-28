// Shared vocabularies of the core modules (FR-QG-12, QG-C9). A value that more than one module compares is written once,
// in an exported `as const` array here; the named constants are its elements. The constants gate reads the literals of
// exported arrays, so a literal of one of these values stays a hit outside the kernel. The kernel holds no domain nouns
// (AB-11): these are the answers and states that modules share, not their entities.

/** The qualities of a measurement (US-WAC-02): healthy growth, etiolated (thin) growth, or conspicuous: a concern. */
export const QUALITIES = ["healthy", "etiolated", "conspicuous"] as const;
export type Quality = (typeof QUALITIES)[number];
/** The quality `healthy`: a healthy measurement (US-WAC-02). */
export const QUALITY_HEALTHY = QUALITIES[0];
/** The quality `etiolated`: etiolation never counts as success (US-WAC-04). */
export const QUALITY_ETIOLATED = QUALITIES[1];
/**
 * The quality `conspicuous` (German "Auffällig"): a concern such as discolouration, suspected rot, lice or leaf necrosis,
 * never a diagnosis (P-08). Like etiolation it never counts as success (US-WAC-02, US-WAC-04).
 */
export const QUALITY_CONSPICUOUS = QUALITIES[2];

/** The two answers to a request: accept or decline (a friend request, US-SOZ-02, and a swap answer). */
export const ANSWER_DECISIONS = ["accept", "decline"] as const;
export type AnswerDecision = (typeof ANSWER_DECISIONS)[number];
/** Accept a request. */
export const ANSWER_ACCEPT = ANSWER_DECISIONS[0];
/** Decline a request. */
export const ANSWER_DECLINE = ANSWER_DECISIONS[1];

/** The stored answers of a match card: no, or later (US-TAU-02). */
export const MATCH_ANSWERS = ["no", "later"] as const;
/** The match card answered with no: the card is not wanted (US-TAU-02). */
export const MATCH_ANSWER_NO = MATCH_ANSWERS[0];
/** "Later" postpones the decision; the Discover decision `later` (US-ENT-04) is the same word. */
export const MATCH_ANSWER_LATER = MATCH_ANSWERS[1];

/** The due status `today` of a treatment that is due today (US-BEH-02); `treatmentStatus` returns it. */
export const DUE_TODAY = "today";
