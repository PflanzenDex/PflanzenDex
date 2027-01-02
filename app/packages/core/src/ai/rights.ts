// Rights of an AI connection (US-KI-07, FR-KI-12): ascending scopes and the class of every released operation.

/** The rights in ascending order; each includes the lower ones (US-KI-07). */
export const AI_RIGHTS = ["read", "drafts", "write"] as const;
export type AiRights = (typeof AI_RIGHTS)[number];

/** The OAuth scope names of the sign-in service (spike TE-15: `pflanzen:read`, `pflanzen:draft`, `pflanzen:write`). */
export const AI_SCOPES: Readonly<Record<AiRights, string>> = {
  read: "pflanzen:read",
  drafts: "pflanzen:draft",
  write: "pflanzen:write",
};

/** The default right of a new connection: create drafts (US-KI-07, E-04). */
export const DEFAULT_AI_RIGHTS: AiRights = "drafts";

export const rankOf = (rights: AiRights): number => AI_RIGHTS.indexOf(rights);
export const lowerOf = (a: AiRights, b: AiRights): AiRights => (rankOf(a) <= rankOf(b) ? a : b);
export const isAiRights = (value: unknown): value is AiRights =>
  typeof value === "string" && (AI_RIGHTS as readonly string[]).includes(value);

/** The highest right a space-separated scope string carries; `null` when it carries none of ours. */
export function rightsOfScope(scope: unknown): AiRights | null {
  if (typeof scope !== "string") return null;
  const names = new Set(scope.split(/\s+/));
  const found = AI_RIGHTS.filter((r) => names.has(AI_SCOPES[r]));
  return found.length === 0 ? null : (found[found.length - 1] as AiRights);
}

/** The class of a released operation (FR-KI-12). `never` is not released via connections at all (FR-KI-10). */
export type OperationClass = "read" | "draft" | "write" | "never";

/**
 * The one place that assigns every operation of the AI interface its class (FR-KI-12). An operation that is not listed is
 * not released. Later stories add their operations here; a test checks that the class matches the right.
 */
export const AI_OPERATION_CLASSES: Readonly<Record<string, OperationClass>> = {
  // Released (US-KI-02 adds `status`, US-KI-01 the reversible writes). `session` tells the client its own rights.
  session: "read",
  status: "read",
  // Content results are drafts (KI-R3): the keeper adopts them in the app.
  propose_draft: "draft",
  draft_types: "read",
  measurement_photo: "read",
  // Tasks from the app (US-KI-08): the client lists them, takes one over or declines it; the result is a draft.
  // Discover (US-ENT-08): the deck is read; "Yes"/"No" needs the right to draft, and runs at once only with "write".
  discover_suggestions: "read",
  discover_draft: "draft",
  discover_decide: "write",
  // Research (US-KI-05): the server checks an image address for reachability and license; the client cannot claim it.
  check_image_source: "read",
  list_tasks: "read",
  // The catalog and the collection by name (US-KI-11): the same reads as the app's own views (KI-R10, FR-KI-14).
  search_species: "read",
  get_species: "read",
  list_specimens: "read",
  get_specimen: "read",
  list_locations: "read",
  list_light_zones: "read",
  list_measurements: "read",
  // Every other area (US-KI-12): the same reads as the app's views, equipment included.
  list_care_phases: "read",
  list_open_treatments: "read",
  list_treatment_history: "read",
  list_watering_due: "read",
  list_reminders: "read",
  get_reminder_settings: "read",
  list_wish_candidates: "read",
  list_bought_wishes: "read",
  list_discarded_wishes: "read",
  get_pokedex_ownership: "read",
  list_pokedex_cards: "read",
  get_achievements: "read",
  get_growth_records: "read",
  list_care_profiles: "read",
  get_light_distribution: "read",
  get_difficulty_comparison: "read",
  list_collection_hints: "read",
  list_catalog_gaps: "read",
  list_my_corrections: "read",
  list_unlocks: "read",
  get_profile: "read",
  list_equipment: "read",
  list_equipment_lamps: "read",
  list_equipment_sensors: "read",
  list_equipment_agents: "read",
  list_equipment_zones: "read",
  list_equipment_needs: "read",
  list_equipment_checks_due: "read",
  list_equipment_wishes: "read",
  list_bought_equipment_wishes: "read",
  list_discarded_equipment_wishes: "read",
  list_ai_log: "read",
  list_ai_drafts: "read",
  // Rule discovery (US-KI-13): the rules a client respects before it writes, the same for every account.
  describe_rules: "read",
  // Keeping the specimens (US-KI-14): facts the keeper has, reversible, so `write`; with "create drafts" they arrive as a
  // draft of the same content (US-KI-07). Archiving is destructive and waits for the class `confirm` (US-KI-16).
  create_specimen: "write",
  set_specimen_marker: "write",
  correct_catch_date: "write",
  set_specimen_location: "write",
  set_specimen_light_zone: "write",
  repot_specimen: "write",
  restore_specimen: "write",
  // A measurement (US-WAC-01) and the watering of several specimens (US-MON-05): facts the keeper has, so `write` too.
  record_measurement: "write",
  record_watering: "write",
  // The care of the plants (US-BEH-01, US-BEH-03, US-PHA-03, US-WAC-06). A photo never replaces one: that deletes for good.
  plan_treatment: "write",
  complete_treatment: "write",
  confirm_care_phase_move: "write",
  attach_measurement_photo: "write",
  // Value and day of a measurement (US-WAC-08): a second correction takes it back. Deleting one waits for `confirm` (US-KI-16).
  correct_measurement: "write",
  // Keeping the locations and light zones (US-KI-15, US-LIC-05); deleting one waits for the class `confirm` (US-KI-16).
  create_location: "write",
  update_location: "write",
  create_light_zone: "write",
  update_light_zone: "write",
  apply_default_light_zones: "write",
  apply_default_locations: "write",
  check_species_name: "read",
  claim_task: "draft",
  decline_task: "draft",
  // Never released via connections (FR-KI-10): friends' data, sharing, swaps, account, connections, partners.
  friends_data: "never",
  sharing_settings: "never",
  offers_and_swaps: "never",
  accept_swap: "never",
  hand_over: "never",
  delete_account: "never",
  export_account: "never",
  manage_connections: "never",
  partner_data: "never",
  // Human-only functions (FR-KI-22): no connection reaches them; a call answers `ai.not_released` (NOT_RELEASED_CALLS).
  profile_settings: "never",
  push_subscriptions: "never",
  calm_mode: "never",
  onboarding_settings: "never",
  keeper_switches: "never",
  friend_visibility: "never",
  review_functions: "never",
  operator_functions: "never",
  // The private notes of a specimen (US-BES-18, P-05) and the CSV import of plants (US-BES-18, owner decision 2026-11-06).
  private_notes: "never",
  csv_import: "never",
};

const NEEDED: Readonly<Record<Exclude<OperationClass, "never">, AiRights>> = {
  read: "read",
  draft: "drafts",
  write: "write",
};

/** The right an operation needs; `null` for an unknown or never released operation. */
export function rightNeeded(operation: string): AiRights | null {
  const cls = AI_OPERATION_CLASSES[operation];
  return cls === undefined || cls === "never" ? null : NEEDED[cls];
}

/** Whether a connection with these rights may call the operation (KI-R8: the server decides). */
export function mayCall(rights: AiRights, operation: string): boolean {
  const needed = rightNeeded(operation);
  return needed !== null && rankOf(rights) >= rankOf(needed);
}
