// Module register (AB-13): the single source for the module boundary checks (AB-7 to AB-14, FR-QG-19, ADR 0003, 0012).
// Read by tools/check/code/check-boundaries.mjs (imports, structure, migrations) and findSchemaViolations in db.
// A module folder is `packages/<core|db|api|web>/src/<name>/` with an `index.ts` as its public interface; without such
// folders the gate is idle. `dependsOn` is the dependency matrix: `A -> B` may be imported only if B is listed for A; a
// new edge changes this file in the same PR, cycles are always an error (AB-8). `epics` maps epics to modules (report only).
// Foreign keys across modules only tenant-safe as (account_id, id) on allowed dependencies (O-2), plus reference tables.
import {
  GLOBAL_REFERENCE_TABLES,
  KERNEL_FOLDERS,
  KERNEL_GLOSSARY_WORDS,
  LEGACY_MIGRATIONS,
  LEGACY_TABLE_NAMES,
  PORTS_WITHOUT_CONTRACT_TEST,
} from "./module-rules.config.mjs";

const MODULE_RULES = { KERNEL_FOLDERS, KERNEL_GLOSSARY_WORDS, PORTS_WITHOUT_CONTRACT_TEST };
const MODULES = [
  {
    name: "kernel",
    epics: ["TE"],
    tables: ["account", "idempotency", "schema_migrations", "medium"],
    dependsOn: [],
    ports: ["DataSource", "IdempotencyStore"],
  },
  {
    // Platform module (TE-06, ADR 0003 table "jobs"): PostgreSQL job queue and runner; MON, POK and KI depend on it, not back.
    name: "jobs",
    epics: ["TE"],
    tables: ["job"],
    dependsOn: ["kernel"],
    ports: ["JobQueue"],
  },
  {
    // Platform module (TE-05): object store port with an S3 adapter, image processing (strip EXIF/GPS). No table yet.
    name: "media",
    epics: ["TE"],
    tables: [],
    dependsOn: ["kernel"],
    ports: ["ObjectStore", "ImageProcessor"],
  },
  {
    name: "account",
    epics: ["ACC"],
    tables: [
      "account_data",
      "account_role",
      "invitation",
      "access_setting",
      "operator_cost",
      "account_feature",
      "account_unlock",
      "account_style",
      "account_hint",
      "account_keeper_switch",
    ],
    dependsOn: ["kernel", "achievements"], // web only: the calm mode switch sits on the settings page (US-ACH-08)
    ports: [],
  },
  // The demo account of the test host (US-ACC-07): its seed stays in perf/ and is wired by src/demo-data.ts.
  { name: "demo", epics: ["ACC"], tables: [], dependsOn: ["kernel", "account"], ports: [] },
  {
    name: "catalog",
    epics: ["BES"],
    // prettier-ignore
    tables: ["species", "species_name", "species_version", "review_case", "review_decision", "catalog_source_snapshot", "catalog_field_provenance", "catalog_correction", "catalog_correction_vote", "catalog_seed_history", "catalog_merge"],
    dependsOn: ["kernel"],
    // SpeciesRepointer (db): a merge re-points references of higher modules; each implements it for its tables (US-BES-10).
    // EntryRepointer (db): the same for the merge of two approved cultivar entries, for every account (US-VAR-03).
    ports: ["SpeciesRepointer", "EntryRepointer"],
  },
  {
    name: "light",
    epics: ["LIC"],
    tables: ["light_zone", "location"],
    dependsOn: ["kernel"],
    ports: ["ZoneUsage"],
  },
  {
    name: "collection",
    epics: ["BES"],
    tables: ["specimen", "care_profile", "specimen_provenance", "repot", "repot_sign"],
    dependsOn: ["kernel", "catalog", "light"],
    ports: ["TargetLocationSource", "MeasurementSource", "TreatmentSource"],
  },
  {
    name: "monitoring",
    epics: ["MON"],
    tables: [
      "reminder",
      "reminder_setting",
      "watering_log",
      "fertilizing_log",
      "sensor",
      "measurements",
      "delivery_channel",
    ],
    dependsOn: ["kernel", "collection", "jobs"],
    ports: ["OccasionSource"],
  },
  {
    name: "care",
    epics: ["PHA", "BEH", "WAC"],
    tables: ["treatment", "measurement", "measurement_deleted", "leaf", "variegation_event"],
    dependsOn: ["kernel", "catalog", "light", "collection", "monitoring", "achievements", "jobs"],
    ports: [],
  },
  {
    name: "wishlist",
    epics: ["WUN"],
    tables: ["wish", "discover_postponement"],
    dependsOn: ["kernel", "catalog", "light", "collection"],
    ports: [],
  },
  {
    name: "pokedex",
    epics: ["POK"],
    tables: ["taxon", "taxon_attribute", "taxon_image", "pokedex_state"],
    dependsOn: ["kernel", "catalog", "collection"],
    ports: [],
  },
  {
    name: "equipment",
    epics: ["EQU", "SUB"],
    // prettier-ignore
    tables: ["equipment", "supply", "recommendation", "lamp_measurement", "equipment_setting", "pot_placement", "substrate_component", "component_stock"],
    dependsOn: ["kernel", "light", "collection", "wishlist", "monitoring"],
    ports: [],
  },
  {
    name: "social",
    epics: ["SOZ"],
    tables: ["friendship", "friend_code", "sharing", "feed_seen", "event"],
    dependsOn: ["kernel", "account", "catalog", "collection", "care", "pokedex", "monitoring"],
    ports: [],
  },
  {
    // Swapping (ADR 0012): no back edge, `social` and `collection` never import it.
    name: "swap",
    epics: [],
    tables: ["offer", "swap", "swap_match_answer", "swap_notice_push"],
    dependsOn: ["kernel", "social", "collection", "catalog", "care"],
    ports: [],
  },
  {
    // Achievements (ADR 0014, epic ACH): pure logic over facts of the keeper's data, adapters in the api, imports only the kernel.
    name: "achievements",
    epics: ["ACH"],
    tables: ["achievement_setting", "achievement_seen", "achievement_rhythm_pause"],
    dependsOn: ["kernel"],
    ports: [],
  },
  {
    // Export and deletion of all data of one account (US-ACC-04); reads the data tables from the catalog, owns only its request and log.
    name: "privacy",
    epics: ["ACC"],
    tables: ["account_deletion", "deletion_log"],
    dependsOn: ["kernel", "media", "catalog", "jobs"],
    ports: ["AccountDataSource"],
  },
  {
    name: "discover",
    epics: ["ENT"],
    tables: ["proposal_entscheidung"],
    dependsOn: ["kernel", "catalog", "light", "collection", "care", "wishlist", "pokedex"],
    ports: [],
  },
  {
    name: "today",
    epics: [],
    tables: [],
    dependsOn: ["kernel", "light", "collection", "care", "wishlist", "monitoring", "equipment"],
    ports: [],
  },
  {
    name: "ai",
    // The keeper's AI client (ADR 0013, epic KI). Further tables follow with their stories.
    epics: ["KI"],
    tables: ["ai_connection", "ai_log", "ai_draft", "ai_task"],
    dependsOn: ["kernel", "account", "today"],
    ports: [],
  },
];

// Transition (ratchet, may only shrink): folders directly below `packages/<pkg>/src/` that belong to no module yet;
// any other folder that is no module fails (AB-13); an entry whose folder is gone is an error.
const UNMODULED_FOLDERS = {};

// Module-named folders that exist but do not meet the rules yet (ratchet, like the list above).
const MODULE_FOLDERS_IN_TRANSITION = {};
const KERNEL = "kernel";
export const MODULE_CONFIG = {
  MODULES,
  KERNEL,
  LEGACY_MIGRATIONS,
  LEGACY_TABLE_NAMES,
  UNMODULED_FOLDERS,
  MODULE_FOLDERS_IN_TRANSITION,
  GLOBAL_REFERENCE_TABLES,
  ...MODULE_RULES,
};
