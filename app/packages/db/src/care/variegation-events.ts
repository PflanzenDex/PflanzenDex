import type {
  SharedVariegationEvent,
  VariegationChange,
  VariegationEventRow,
  VariegationEventValues,
  VariegationStore,
  VariegationTarget,
} from "@pflanzendex/core";
import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

// `date` comes back as text (the driver would build a `Date` in the server's time zone, NFR-08). `createdAt` is a
// fixed-width UTC timestamp, so the order of the text is the order of the moments (ties on one date, US-VAR-07).
const COLUMNS = `id, specimen_id as "specimenId", to_char(date, 'YYYY-MM-DD') as date, type, note, photo,
  to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "createdAt"`;

const NEWEST_FIRST = "order by date desc, created_at desc, id";
const FOREIGN_KEY = "23503";
/** The event of that plant, locked, so the photo it had is read and replaced in one statement. */
const BEFORE = `with before as (
  select id, photo from variegation_event where id = $1 and specimen_id = $2 for update
)`;

type Changed = VariegationEventRow & { readonly removedPhoto: string | null };

/**
 * Adapter for the variegation events (US-VAR-07, DM-VAR-04); every call runs as the account of the caller under the row
 * rules (P-04). The plant hangs on the own account through the composite foreign key (account_id, specimen_id): a plant
 * of another account is unknown to the database, even if someone guesses its ID.
 */
export class VariegationPostgres implements VariegationStore {
  constructor(private readonly pool: Pool) {}

  private async rows<T extends object>(
    userId: string,
    sql: string,
    values: unknown[],
  ): Promise<T[]> {
    const r = await withAccount(this.pool, userId, (c) => c.query<T>(sql, values));
    return r.rows;
  }

  async list(userId: string, specimenId: string): Promise<readonly VariegationEventRow[]> {
    return this.rows<VariegationEventRow>(
      userId,
      `select ${COLUMNS} from variegation_event where specimen_id = $1 ${NEWEST_FIRST}`,
      [specimenId],
    );
  }

  async find(userId: string, specimenId: string, eventId: string) {
    const found = await this.rows<VariegationEventRow>(
      userId,
      `select ${COLUMNS} from variegation_event where id = $1 and specimen_id = $2`,
      [eventId, specimenId],
    );
    return found[0] ?? null;
  }

  /** One statement: all or nothing. A plant of another account counts as unknown and writes nothing. */
  async create(userId: string, w: VariegationEventValues) {
    try {
      const made = await this.rows<VariegationEventRow>(
        userId,
        `insert into variegation_event (account_id, specimen_id, date, type, note)
         values ($1, $2, $3, $4, $5) returning ${COLUMNS}`,
        [userId, w.specimenId, w.date, w.type, w.note],
      );
      return made[0] as VariegationEventRow;
    } catch (e) {
      const f = e as { code?: string; constraint?: string };
      if (f.code === FOREIGN_KEY && f.constraint === "variegation_event_specimen")
        return "specimen_unknown" as const;
      throw e;
    }
  }

  /** All plants of the account at once: the row rule alone keeps it to the own rows (US-VAR-08, P-04). */
  async listAll(userId: string): Promise<readonly VariegationEventRow[]> {
    return this.rows<VariegationEventRow>(
      userId,
      `select ${COLUMNS} from variegation_event ${NEWEST_FIRST}`,
      [],
    );
  }

  async update(userId: string, specimenId: string, eventId: string, change: VariegationChange) {
    const changed = await this.rows<Changed>(
      userId,
      `${BEFORE}
       update variegation_event set date = $3, type = $4, note = $5,
         photo = case when $6::boolean then null else variegation_event.photo end
       from before where variegation_event.id = before.id
       returning variegation_event.id, specimen_id as "specimenId", to_char(date, 'YYYY-MM-DD') as date, type, note,
         variegation_event.photo,
         to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "createdAt",
         case when $6::boolean then before.photo end as "removedPhoto"`,
      [eventId, specimenId, change.date, change.type, change.note, change.removePhoto],
    );
    if (!changed[0]) return null;
    const { removedPhoto, ...row } = changed[0];
    return { row, removedPhoto };
  }

  /** With `replace` false a photo that arrived meanwhile stays, and nothing is written. */
  async setPhoto(
    userId: string,
    target: VariegationTarget,
    photo: string,
    opts: { readonly replace: boolean },
  ) {
    const set = await this.rows<{ previous: string | null }>(
      userId,
      `${BEFORE}
       update variegation_event set photo = $3 from before
       where variegation_event.id = before.id and (before.photo is null or $4::boolean)
       returning before.photo as previous`,
      [target.eventId, target.specimenId, photo, opts.replace],
    );
    return set[0] ?? null;
  }

  async remove(userId: string, specimenId: string, eventId: string) {
    const gone = await this.rows<{ photo: string | null }>(
      userId,
      "delete from variegation_event where id = $1 and specimen_id = $2 returning photo",
      [eventId, specimenId],
    );
    return gone[0] ?? null;
  }

  /**
   * The events friends see of the owner's shared plants: type and date only, newest first. The query selects nothing
   * else, so a note or a photo name never leaves the database on this path (P-05, US-SOZ-04, QG-D2).
   */
  async sharedOf(
    ownerId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly SharedVariegationEvent[]>> {
    const found = await this.rows<SharedVariegationEvent & { specimenId: string }>(
      ownerId,
      `select specimen_id as "specimenId", type, to_char(date, 'YYYY-MM-DD') as date from variegation_event
       where specimen_id = any($1) ${NEWEST_FIRST}`,
      [specimenIds],
    );
    const bySpecimen = new Map<string, SharedVariegationEvent[]>();
    for (const { specimenId, type, date } of found) {
      const list = bySpecimen.get(specimenId) ?? [];
      list.push({ type, date });
      bySpecimen.set(specimenId, list);
    }
    return bySpecimen;
  }
}
