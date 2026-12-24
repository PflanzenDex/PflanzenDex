// SQL shared by the measurement adapters (`measurements.ts`, `measurement-edit.ts`).

// `date` comes back as text (the driver would build a `Date` in the server's time zone, NFR-08) and
// `numeric` as a number instead of text.
export const COLUMNS = `id, specimen_id as "specimenId", to_char(date, 'YYYY-MM-DD') as date, value::float8 as value,
  quality, note, rated_by as "ratedBy", photo`;

/** SQLSTATE of a foreign key violation (the composite key to the specimen of the account). */
export const FOREIGN_KEY = "23503";

/** SQLSTATE of a unique violation (the primary key is global: an ID of another account conflicts too). */
export const UNIQUE_VIOLATION = "23505";
