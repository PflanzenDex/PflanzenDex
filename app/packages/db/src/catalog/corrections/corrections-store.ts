import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";
import { COLUMN, FIELD, ISO } from "./fields.ts";
import {
  acceptCorrection,
  castVote,
  historyOf,
  openCorrectionsOfSpecies,
  rejectCorrection,
  revertField,
  voteCounts,
  withdrawCorrection,
} from "./statements.ts";
import { tradeNameHolders, tradeNameTargetOf } from "./trade-name-statements.ts";
// Shapes of `core` (type-only import through its public entry, AB-2).
import type {
  Correction,
  CorrectionEntry,
  CorrectionField,
  CorrectionStore,
  OpenCorrection,
  ProposalField,
  TradeNameTarget,
  Vote,
  VoteOutcome,
} from "@pflanzendex/core";

const UNIQUE_VIOLATION = "23505";

interface Row {
  id: string;
  speciesId: string;
  latinName: string;
  field: string;
  oldValue: string | null;
  proposedValue: string | null;
  reason: string;
  source: string | null;
  status: Correction["status"];
  createdAt: string;
  decidedAt: string | null;
  decisionReason: string | null;
}
const COLUMNS = `k.id, k.species_id as "speciesId", s.latin_name as "latinName", k.field,
  k.old_value as "oldValue", k.proposed_value as "proposedValue", k.reason, k.source, k.status,
  ${ISO("k.created_at")} as "createdAt", ${ISO("k.decided_at")} as "decidedAt", k.decision_reason as "decisionReason"`;
const toCorrection = (r: Row): Correction => ({ ...r, field: FIELD[r.field] as ProposalField });

/**
 * Database side of the corrections (US-BES-16). Proposals are plain inserts under the row rule of the creator; accept,
 * reject and revert are database functions that check the reviewer role themselves (the application role cannot write
 * `species`), so a hand-made statement cannot decide either (P-03, P-04).
 */
export class CorrectionPostgres implements CorrectionStore {
  constructor(private readonly pool: Pool) {}

  async speciesValue(userId: string, speciesId: string, field: CorrectionField) {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ latin_name: string; value: string | null; status: string | null }>(
        `select latin_name, ${COLUMN[field]} as value, species_status(id) as status from species where id = $1`,
        [speciesId],
      ),
    );
    const row = r.rows[0];
    if (!row || (row.status !== "curated" && row.status !== "reviewed")) return null;
    return { latinName: row.latin_name, value: row.value };
  }

  /** The target of a trade-name proposal: an approved entry visible to the caller, and whether it holds `norm` already. */
  tradeNameTarget(
    userId: string,
    speciesId: string,
    norm: string,
  ): Promise<TradeNameTarget | null> {
    return tradeNameTargetOf(this.pool, userId, speciesId, norm);
  }

  async create(userId: string, v: Parameters<CorrectionStore["create"]>[1]) {
    try {
      const r = await withAccount(this.pool, userId, async (c) => {
        const ins = await c.query<{ id: string }>(
          `insert into catalog_correction (account_id, species_id, field, proposed_value, reason, source, norm)
           values ($1, $2, $3, $4, $5, $6, $7) returning id`,
          [
            userId,
            v.speciesId,
            COLUMN[v.field],
            v.proposedValue,
            v.reason,
            v.source,
            v.norm ?? null,
          ],
        );
        const rows = await c.query<Row>(
          `select ${COLUMNS} from catalog_correction k join species s on s.id = k.species_id where k.id = $1`,
          [ins.rows[0]?.id],
        );
        return rows.rows[0] as Row;
      });
      return toCorrection(r);
    } catch (e) {
      if ((e as { code?: string }).code !== UNIQUE_VIOLATION) throw e;
      // The open correction of somebody else is not readable under the row rule; the id is the proof it exists.
      // A trade name is the same proposal for the same folded name, whatever its spelling (US-VAR-01).
      const dup = await withAccount(this.pool, userId, (c) =>
        v.field === "tradeName"
          ? c.query<{ id: string }>("select open_trade_correction_id($1, $2) as id", [
              v.speciesId,
              v.norm,
            ])
          : c.query<{ id: string }>("select open_correction_id($1, $2, $3) as id", [
              v.speciesId,
              COLUMN[v.field],
              v.proposedValue,
            ]),
      );
      return { duplicate: dup.rows[0]?.id ?? "" };
    }
  }

  async listOpen(userId: string): Promise<readonly CorrectionEntry[]> {
    return withAccount(this.pool, userId, async (c) => {
      const r = await c.query<Row & { currentValue: string | null }>(
        `select id, species_id as "speciesId", latin_name as "latinName", field, old_value as "oldValue",
                proposed_value as "proposedValue", reason, source, status,
                ${ISO("created_at")} as "createdAt", ${ISO("decided_at")} as "decidedAt",
                decision_reason as "decisionReason", current_value as "currentValue"
           from open_catalog_corrections()`,
      );
      const byId = await voteCounts(
        c,
        r.rows.map((x) => x.id),
      );
      const holders = await tradeNameHolders(c);
      return r.rows.map((x) => ({
        ...toCorrection(x),
        currentValue: x.currentValue,
        confirmations: byId.get(x.id)?.confirmations ?? 0,
        disputes: byId.get(x.id)?.disputes ?? 0,
        duplicates: holders.get(x.id) ?? [],
      }));
    });
  }

  vote(userId: string, id: string, vote: Vote | null): Promise<VoteOutcome> {
    return castVote(this.pool, userId, id, vote);
  }

  listForSpecies(userId: string, speciesId: string): Promise<readonly OpenCorrection[] | null> {
    return openCorrectionsOfSpecies(this.pool, userId, speciesId);
  }

  async listMine(userId: string): Promise<readonly Correction[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<Row>(
        `select ${COLUMNS} from catalog_correction k join species s on s.id = k.species_id
          where k.account_id = $1 order by k.created_at desc, k.id`,
        [userId],
      ),
    );
    return r.rows.map(toCorrection);
  }

  accept(userId: string, id: string) {
    return acceptCorrection(this.pool, userId, id);
  }

  withdraw(userId: string, id: string) {
    return withdrawCorrection(this.pool, userId, id);
  }

  reject(userId: string, id: string, reason: string) {
    return rejectCorrection(this.pool, userId, id, reason);
  }

  history(userId: string, speciesId: string, field: CorrectionField) {
    return historyOf(this.pool, userId, speciesId, field);
  }

  revert(userId: string, speciesId: string, field: CorrectionField, version: number) {
    return revertField(this.pool, userId, { speciesId, field, version });
  }
}
