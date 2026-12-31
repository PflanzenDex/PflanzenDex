// The read columns of a cultivar entry (US-VAR-01, FR-VAR-01, DM-VAR-01): its species, the names it is also sold under
// and the family it takes from its species. All of them are read from the entry `a`.

/** A value of the approved species of a linked cultivar entry; `null` without one. */
const ofSpecies = (value: string) =>
  `case when a.parent_species_id is not null then (select ${value} from species p
     where p.id = a.parent_species_id and p.review_status in ('curated', 'reviewed')) end`;

/** A cultivar has no family of its own: a linked one shows the family of its species. */
const INHERITED: ReadonlySet<string> = new Set(["family_latin", "family_german"]);

export const selectColumn = (column: string): string =>
  INHERITED.has(column) ? `coalesce(${ofSpecies(`p.${column}`)}, a.${column})` : `a.${column}`;

/** The species of a cultivar entry and its aliases: trade names, and for a keeper's proposal the synonyms. */
export const CULTIVAR_COLUMNS = `${ofSpecies("json_build_object('id', p.id, 'latinName', p.latin_name)")} as "parentSpecies",
  case when a.cultivar is not null then
    coalesce((select array_agg(distinct n.display order by n.display) from species_name n
               where n.species_id = a.id and n.field in ('trade', 'synonym')), '{}')
    else '{}' end as "tradeNames"`;
