/**
 * Entries of the former type `Substrate` were copied to the substrate stock (US-SUB-01, migration 0063). The old rows
 * stay stored for the previous app version; no equipment read or write reaches them.
 */
export const NOT_MOVED = "type <> 'Substrate'";

/** Whether the account has equipment that the app shows, or substrate stock (NFR-12). */
export const HAS_ANY = `select exists(select 1 from equipment where ${NOT_MOVED})
  or exists(select 1 from component_stock) as found`;

/** The columns of an equipment row as `EquipmentRow` (US-EQU-01 to US-EQU-05). */
// Dates leave as text `YYYY-MM-DD` (NFR-08), the price as a number.
export const COLUMNS = `id, type, name, status, manufacturer, model, product_id as "productId",
  price_eur::float8 as "priceEur", to_char(bought_at, 'YYYY-MM-DD') as "boughtAt", note,
  light_zone_id as "lightZoneId", power_w as "powerW", lux_statement as "luxStatement",
  to_char(in_operation_since, 'YYYY-MM-DD') as "inOperationSince", check_interval_days as "checkIntervalDays",
  to_char(last_checked_on, 'YYYY-MM-DD') as "lastCheckedOn", lifetime_value as "lifetimeValue",
  lifetime_source as "lifetimeSource", case when status is null then coalesce(supply, 'available') end as supply,
  agent_link as "agentLink", assigned_specimen_id as "assignedSpecimenId",
  assigned_location_id as "assignedLocationId", diameter_cm::float8 as "diameterCm",
  height_cm::float8 as "heightCm", material, drainage`;
