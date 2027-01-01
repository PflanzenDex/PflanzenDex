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

/** The names of the entries that were merged into this one, the earliest merge first (US-VAR-03, DM-VAR-01). */
const FORMER_NAMES = `coalesce((select array_agg(m.former_name order by m.merged_at, m.former_name) from catalog_merge m
               where m.into_species_id = a.id), '{}')`;

/**
 * The trade names that have a source (FR-BES-29, US-VAR-01): each with the link, the license and the day of the source that
 * states it, ordered by name. The same cultivar rule as `tradeNames`. The former-name rule applies to synonyms only, so it is
 * not repeated here. `jsonb` rather than `json`: the columns of a read may take part in DISTINCT, which json cannot.
 */
const TRADE_NAME_SOURCES = `case when a.cultivar is not null then
    coalesce((select jsonb_agg(jsonb_build_object('name', n.display, 'source', n.source, 'link', n.link,
                 'license', n.license, 'retrievedOn', to_char(n.retrieved_on, 'YYYY-MM-DD')) order by n.display)
               from species_name n where n.species_id = a.id and n.field = 'trade' and n.source is not null), '[]'::jsonb)
    else '[]'::jsonb end`;

/**
 * The species of a cultivar entry and its aliases: trade names, and for a keeper's proposal the synonyms. A former name of
 * a merged entry is an alias too, but it has its own line, so it is not listed again as a name the plant is sold under.
 */
export const CULTIVAR_COLUMNS = `${ofSpecies("json_build_object('id', p.id, 'latinName', p.latin_name)")} as "parentSpecies",
  case when a.cultivar is not null then
    coalesce((select array_agg(distinct n.display order by n.display) from species_name n
               where n.species_id = a.id and n.field in ('trade', 'synonym')
                 and not (n.field = 'synonym' and n.display = any (${FORMER_NAMES}))), '{}')
    else '{}' end as "tradeNames",
  ${TRADE_NAME_SOURCES} as "tradeNameSources",
  ${FORMER_NAMES} as "formerNames"`;
