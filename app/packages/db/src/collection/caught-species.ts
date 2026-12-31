import type { CaughtSpecies } from "../catalog/index.ts";

/** An own specimen that is not archived and whose species fits `of` (the rule `isActive`). */
const active = (of: string) =>
  `exists (select from specimen s where s.account_id = current_account()
                and ${of} and s.status <> 'archived')`;

/**
 * The port `CaughtSpecies` of the catalog (FR-BES-24, US-POK-06): an account has caught a species when one of its
 * specimens of it, or of a cultivar entry linked to it (US-VAR-02), is not archived. The species search composes it for
 * its filter `uncaught`; it runs under `withAccount`, so a foreign specimen never counts (P-04).
 */
export const CAUGHT_SPECIES: CaughtSpecies = {
  condition: (alias) => {
    const own = active(`s.species_id = ${alias}.id`);
    const cultivar = active(
      `s.species_id in (select c.id from species c where c.parent_species_id = ${alias}.id)`,
    );
    return `(${own} or ${cultivar})`;
  },
};
