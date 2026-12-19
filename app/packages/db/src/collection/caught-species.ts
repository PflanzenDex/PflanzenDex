import type { CaughtSpecies } from "../catalog/index.ts";

/**
 * The port `CaughtSpecies` of the catalog (FR-BES-24, US-POK-06): an account has caught a species when one of its
 * specimens of it is not archived, the rule of the Pokédex (`isActive`). The species search composes it for its filter
 * `uncaught`; it runs under `withAccount`, so a foreign specimen never counts (P-04).
 */
export const CAUGHT_SPECIES: CaughtSpecies = {
  condition: (alias) =>
    `exists (select from specimen s where s.account_id = current_account()
                and s.species_id = ${alias}.id and s.status <> 'archived')`,
};
